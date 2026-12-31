import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { clockDateReal } from 'src/common/time/clock-date'
import type { PromiseOrValue } from 'src/common/types/common'
import type { IWorker } from '../create/types'
import {
  type WorkerConnection,
  type WorkerConnectRequest,
  WorkerServerResponseType,
} from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import {
  createWorkerConnectPool,
  type WorkerConnectPool,
} from './createWorkerConnectPool'

const MESSAGE_FREE_FAILED =
  '[createWorkerConnectPool] a worker that serves no connection has failed'

describe('createWorkerConnectPool', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /**
   * Runs the steps on a pool of mock workers: a name opens a connection
   * of that name, '-' with a name releases that connection, '!' with a name
   * cancels it, and '*' ends the pool. Expects the connections that the workers got,
   * in this order, each as its name and the index of its worker, such as 'a0'.
   * The workers are indexed in the order of their creation. Expects also the workers
   * that the pool ended, and the connections that it told of their end
   */
  async function test(
    maxCount: number,
    steps: string[],
    expectedServed: string[],
    expectedTerminations?: null | ExpectedTerminations,
  ) {
    const { pool, served, terminatedWorkerIndexes } = createMockPool(maxCount)
    const terminatedConnectionNames: string[] = []
    const connections = new Map<string, WorkerConnection>()
    for (const step of steps) {
      if (step === '*') {
        void pool.terminate()
      } else if (step.startsWith('-')) {
        connections.get(step.substring(1))!.release()
      } else if (step.startsWith('!')) {
        connections.get(step.substring(1))!.abort()
      } else {
        connections.set(
          step,
          connect(pool, step, () => {
            terminatedConnectionNames.push(step)
          }),
        )
      }
    }
    // The pool sends a worker its connections, and ends it, once the worker is created,
    // so this happens after the steps
    expect(terminatedConnectionNames).toEqual([])
    await waitMicrotasks()
    expect(served).toEqual(expectedServed)
    expect(terminatedWorkerIndexes).toEqual(
      expectedTerminations?.workerIndexes ?? [],
    )
    expect(terminatedConnectionNames).toEqual(
      expectedTerminations?.connectionNames ?? [],
    )
  }

  /** Creates a pool of mock workers. A test can give one of them another start by its number in the order of creation */
  function createMockPool(
    maxCount: number,
    start?:
      null | ((createdCount: number) => PromiseOrValue<IWorker> | undefined),
  ) {
    const workers: WorkerMock[] = []
    const createIndexes: number[] = []
    const served: string[] = []
    const terminatedWorkerIndexes: number[] = []
    const pool = createWorkerConnectPool({
      maxCount,
      createWorker: index => {
        createIndexes.push(index)
        const worker = new WorkerMock(
          createIndexes.length - 1,
          served,
          terminatedWorkerIndexes,
        )
        workers.push(worker)
        return start?.(createIndexes.length) ?? worker
      },
    })
    return { pool, workers, createIndexes, served, terminatedWorkerIndexes }
  }

  function connect(
    pool: WorkerConnectPool,
    connectionName: string,
    onTerminate: (error?: null | WorkerError) => void = () => {},
  ): WorkerConnection {
    return pool.connect(connectionName, new MessageChannel().port1, onTerminate)
  }

  it('base', async () => {
    await test(1, ['a'], ['a0'])
    // Connections that follow one another go to the worker that the previous one freed
    await test(3, ['a', '-a', 'b', '-b', 'c'], ['a0', 'b0', 'c0'])
    // Connections open at the same time go to workers of their own
    await test(3, ['a', 'b', 'c'], ['a0', 'b1', 'c2'])
    // A free worker takes the connection before a new worker is created
    await test(3, ['a', 'b', '-a', 'c'], ['a0', 'b1', 'c0'])
  })

  it('queue', async () => {
    // With maxCount workers that serve a connection each, the other connections wait
    await test(1, ['a', 'b'], ['a0'])
    await test(2, ['a', 'b', 'c', 'd'], ['a0', 'b1'])
    // They get the released workers in the order in which they came
    await test(1, ['a', 'b', 'c', '-a', '-b'], ['a0', 'b0', 'c0'])
    await test(2, ['a', 'b', 'c', 'd', '-b', '-a'], ['a0', 'b1', 'c1', 'd0'])
    // A connection that is released before it got a worker leaves the queue and is told of its end
    await test(1, ['a', 'b', 'c', '-b', '-a'], ['a0', 'c0'], {
      workerIndexes: [],
      connectionNames: ['b'],
    })
  })

  it('abort', async () => {
    // The cancel of a connection ends its worker, and the connection is told of it
    await test(1, ['a', '!a'], ['a0'], {
      workerIndexes: [0],
      connectionNames: ['a'],
    })
    // The connection that waits gets a new worker, and so does a later connection
    await test(1, ['a', 'b', '!a'], ['a0', 'b1'], {
      workerIndexes: [0],
      connectionNames: ['a'],
    })
    await test(2, ['a', 'b', '!a', 'c'], ['a0', 'b1', 'c2'], {
      workerIndexes: [0],
      connectionNames: ['a'],
    })
    // A connection that is cancelled in the queue leaves it and ends no worker
    await test(1, ['a', 'b', 'c', '!b', '-a'], ['a0', 'c0'], {
      workerIndexes: [],
      connectionNames: ['b'],
    })
    // A second cancel and the release after it change nothing for the other connections
    await test(1, ['a', 'b', '!a', '!a', '-a', 'c'], ['a0', 'b1'], {
      workerIndexes: [0],
      connectionNames: ['a'],
    })
    await test(1, ['a', 'b', '!b', '!b', '-b', 'c'], ['a0'], {
      workerIndexes: [],
      connectionNames: ['b'],
    })
  })

  it('terminate', async () => {
    // Every connection that is not released is told of the end, also one that waits
    await test(2, ['a', 'b', 'c', '-b', 'd', '*'], ['a0', 'b1', 'c1'], {
      workerIndexes: [0, 1],
      connectionNames: ['d', 'a', 'c'],
    })
    // A later connection starts a new worker
    await test(1, ['a', '*', 'b'], ['a0', 'b1'], {
      workerIndexes: [0],
      connectionNames: ['a'],
    })
  })

  it('a worker gets the port of the connection and the clock of this thread', async () => {
    vi.spyOn(clockDateReal, 'offset', 'get').mockReturnValue(5)
    vi.spyOn(clockDateReal, 'dateMinimum', 'get').mockReturnValue(6)
    const { pool, workers } = createMockPool(1)
    const { port1 } = new MessageChannel()
    pool.connect('a', port1, () => {})
    await waitMicrotasks()
    expect(workers[0].messages).toEqual([
      [
        {
          type: 'connect',
          connectionName: 'a',
          messagePort: port1,
          clockDateRealOffset: 5,
          clockDateRealDateMinimum: 6,
        },
        [port1],
      ],
    ])
  })

  it('a worker created after the pool ended one gets the index of the ended one', async () => {
    const { pool, createIndexes } = createMockPool(3)
    const connectionA = connect(pool, 'a')
    connect(pool, 'b')
    connect(pool, 'c')
    // Ends the worker of index 0, which holds exclusively this cancelled connection
    connectionA.abort()
    connect(pool, 'd')
    expect(createIndexes).toEqual([0, 1, 2, 0])
    await pool.terminate()
  })

  it.each([
    [
      'rejects',
      () => Promise.reject<IWorker>(new Error('[test] start failed')),
    ],
    [
      'throws',
      () => {
        throw new Error('[test] start failed')
      },
    ],
  ])(
    'if createWorker %s, the connection gets the error, and the connection that waits starts another worker',
    async (_, fail) => {
      const { pool, createIndexes, served, terminatedWorkerIndexes } =
        createMockPool(1, createdCount =>
          createdCount === 1 ? fail() : undefined,
        )
      const { port1, port2 } = new MessageChannel()
      const messages: unknown[] = []
      const closed = new Promise<void>(resolve => {
        port2.addEventListener(
          'message',
          ({ data }: MessageEvent<{ type: string }>) => {
            messages.push(data)
            if (data.type === WorkerServerResponseType.close) {
              resolve()
            }
          },
        )
        port2.start()
      })
      const onTerminate = vi.fn()
      const connectionFailed = pool.connect('a', port1, onTerminate)
      connect(pool, 'b')
      await waitMicrotasks()
      expect(createIndexes).toEqual([0, 0])
      expect(served).toEqual(['b1'])
      await closed
      expect(messages).toMatchObject([
        {
          type: WorkerServerResponseType.error,
          error: {
            type: 'worker',
            props: {
              type: WorkerErrorType.fatalError,
              message:
                '[createWorkerConnectPool] worker failed to start: Error: [test] start failed',
            },
            cause: { props: { message: '[test] start failed' } },
          },
        },
        { type: WorkerServerResponseType.close },
      ])

      // The cancel of the connection ends no other worker
      connectionFailed.abort()
      await waitMicrotasks()
      expect(onTerminate).not.toHaveBeenCalled()
      expect(terminatedWorkerIndexes).toEqual([])
      await pool.terminate()
    },
  )

  it('terminate resolves when a worker fails to start while the pool ends it', async () => {
    const start = new ManualPromise<IWorker>()
    const { pool } = createMockPool(1, () => start.promise)
    const onTerminate = vi.fn()
    connect(pool, 'a', onTerminate)
    const terminated = pool.terminate()
    start.reject(new Error('[test] start failed'))
    await terminated
    expect(onTerminate.mock.calls).toEqual([[undefined]])
  })

  it('terminate waits for the end of the workers, and tells the connections also if it fails', async () => {
    const { pool, workers } = createMockPool(2)
    const onTerminate = vi.fn()
    connect(pool, 'a', onTerminate)
    connect(pool, 'b', onTerminate)
    const [ended, endedSecond] = [new ManualPromise(), new ManualPromise()]
    vi.spyOn(workers[0], 'terminate').mockReturnValue(ended.promise)
    vi.spyOn(workers[1], 'terminate').mockReturnValue(endedSecond.promise)
    let isTerminated = false
    const terminated = pool.terminate().finally(() => {
      isTerminated = true
    })
    ended.resolve()
    await waitMicrotasks()
    expect(onTerminate).toHaveBeenCalledTimes(1)
    expect(isTerminated).toBe(false)

    const error = new Error('[test] terminate failed')
    endedSecond.reject(error)
    await expect(terminated).rejects.toBe(error)
    expect(onTerminate).toHaveBeenCalledTimes(2)
  })

  it('a worker that reports an error is ended at once with that error, and the connection that waits gets another one', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const { pool, workers, terminatedWorkerIndexes } = createMockPool(1)
    const onTerminate = vi.fn()
    connect(pool, 'a', onTerminate)
    connect(pool, 'b', onTerminate)
    await waitMicrotasks()
    expect(workers).toHaveLength(1)
    const workerError = new WorkerError(
      WorkerErrorType.fatalError,
      '[test] worker error',
    )
    workers[0].emitError(workerError)
    // The worker has left the pool already, so this changes nothing
    workers[0].emitError(
      new WorkerError(WorkerErrorType.fatalError, '[test] second error'),
    )
    await waitMicrotasks()
    expect(terminatedWorkerIndexes).toEqual([0])
    expect(onTerminate.mock.calls).toEqual([[workerError]])
    expect(workers).toHaveLength(2)
    // The end of the pool is no error of the worker
    await pool.terminate()
    expect(onTerminate.mock.calls).toEqual([[workerError], [undefined]])
    // The connection has got the error, so it does not go to the console
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('a free worker that reports an error leaves the pool, and the error goes to the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const { pool, workers, served, terminatedWorkerIndexes } = createMockPool(1)
    connect(pool, 'a').release()
    await waitMicrotasks()
    const error = new WorkerError(
      WorkerErrorType.fatalError,
      '[test] worker error',
    )
    workers[0].emitError(error)
    // The worker has left the pool already, so this changes nothing
    workers[0].emitError(error)
    expect(consoleError.mock.calls).toEqual([[MESSAGE_FREE_FAILED, error]])
    connect(pool, 'b')
    await waitMicrotasks()
    expect(terminatedWorkerIndexes).toEqual([0])
    expect(served).toEqual(['a0', 'b1'])
    await pool.terminate()
  })

  it.each([
    ['goes to the console', false],
    ['does not go to the console if the pool has ended meanwhile', true],
  ])(
    'the error of a start whose connection has been released %s',
    async (_, isPoolEnded) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue()
      const start = new ManualPromise<IWorker>()
      const { pool } = createMockPool(1, () => start.promise)
      connect(pool, 'a').release()
      const terminated = isPoolEnded ? pool.terminate() : null
      const error = new Error('[test] start failed')
      start.reject(error)
      await terminated
      await waitMicrotasks()
      expect(consoleError.mock.calls).toEqual(
        isPoolEnded ? [] : [[MESSAGE_FREE_FAILED, error]],
      )
    },
  )

  it('errors', () => {
    for (const maxCount of [0, 1.5, NaN, Infinity]) {
      expect(() => createMockPool(maxCount)).toThrow(
        `[createWorkerConnectPool] maxCount (${maxCount}) should be an integer >= 1`,
      )
    }
  })
})

/**
 * A worker that runs nothing. It records the name of each connection that it gets,
 * followed by its own index, and its index when it is ended,
 * and reports an error when a test calls emitError
 */
class WorkerMock implements IWorker {
  readonly messages: unknown[] = []
  readonly #index: number
  readonly #served: string[]
  readonly #terminatedWorkerIndexes: number[]
  readonly #errorListeners = new Set<(error: WorkerError) => void>()

  constructor(
    index: number,
    served: string[],
    terminatedWorkerIndexes: number[],
  ) {
    this.#index = index
    this.#served = served
    this.#terminatedWorkerIndexes = terminatedWorkerIndexes
  }

  postMessage(message: WorkerConnectRequest, transfer: unknown[]): void {
    this.messages.push([message, transfer])
    this.#served.push(`${message.connectionName}${this.#index}`)
  }

  on(event: string, listener: (value: never) => void): this {
    if (event === 'error') {
      this.#errorListeners.add(listener as (error: WorkerError) => void)
    }
    return this
  }

  off(event: string, listener: (value: never) => void): this {
    if (event === 'error') {
      this.#errorListeners.delete(listener as (error: WorkerError) => void)
    }
    return this
  }

  /** Reports the error to the error listeners, as a real worker does at a failure */
  emitError(error: WorkerError): void {
    for (const listener of this.#errorListeners) {
      listener(error)
    }
  }

  terminate(): Promise<void> {
    this.#terminatedWorkerIndexes.push(this.#index)
    return Promise.resolve()
  }
}

/** The workers that the pool ended, and the connections that it told of it, in their order */
type ExpectedTerminations = {
  workerIndexes: number[]
  connectionNames: string[]
}
