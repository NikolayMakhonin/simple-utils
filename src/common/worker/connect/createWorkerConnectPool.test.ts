import { describe, expect, it } from 'vitest'
import type { IWorker, WorkerConnection, WorkerConnectRequest } from '../types'
import { createWorkerConnectPool } from './createWorkerConnectPool'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'

describe('createWorkerConnectPool', () => {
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
    const served: string[] = []
    const terminatedWorkerIndexes: number[] = []
    const terminatedConnectionNames: string[] = []
    let createdCount = 0
    const pool = createWorkerConnectPool({
      maxCount,
      createWorker: () =>
        new WorkerMock(createdCount++, served, terminatedWorkerIndexes),
    })
    const connections = new Map<string, WorkerConnection>()
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      if (step === '*') {
        void pool.terminate()
      } else if (step.startsWith('-')) {
        connections.get(step.substring(1))!.release()
      } else if (step.startsWith('!')) {
        connections.get(step.substring(1))!.abort()
      } else {
        connections.set(
          step,
          pool.connect(step, new MessageChannel().port1, () => {
            terminatedConnectionNames.push(step)
          }),
        )
      }
    }
    // The pool sends a worker its connections, and ends it, once the worker is created,
    // so this happens after the steps
    await waitMicrotasks()
    expect(served).toEqual(expectedServed)
    expect(terminatedWorkerIndexes).toEqual(
      expectedTerminations?.workerIndexes ?? [],
    )
    expect(terminatedConnectionNames).toEqual(
      expectedTerminations?.connectionNames ?? [],
    )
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

  it('a worker created after the pool ended one gets the index of the ended one', async () => {
    const createIndexes: number[] = []
    const pool = createWorkerConnectPool({
      maxCount: 3,
      createWorker: index => {
        createIndexes.push(index)
        return new WorkerMock(index, [], [])
      },
    })
    function connect(connectionName: string) {
      return pool.connect(connectionName, new MessageChannel().port1, () => {})
    }
    const connectionA = connect('a')
    connect('b')
    connect('c')
    // Ends the worker of index 0, which holds exclusively this cancelled connection
    connectionA.abort()
    connect('d')
    expect(createIndexes).toEqual([0, 1, 2, 0])
    await pool.terminate()
  })

  it('a worker that fails to start leaves the pool, and the connection that waits starts another one', async () => {
    async function test(fail: () => Promise<IWorker>) {
      const createIndexes: number[] = []
      const served: string[] = []
      const pool = createWorkerConnectPool({
        maxCount: 1,
        createWorker: index => {
          createIndexes.push(index)
          return createIndexes.length === 1
            ? fail()
            : new WorkerMock(index, served, [])
        },
      })
      pool.connect('a', new MessageChannel().port1, () => {})
      pool.connect('b', new MessageChannel().port1, () => {})
      await waitMicrotasks()
      expect(createIndexes).toEqual([0, 0])
      expect(served).toEqual(['b0'])
      await pool.terminate()
    }

    await test(async () => {
      throw new Error('[test] start failed')
    })
    await test(() => {
      throw new Error('[test] start failed')
    })
  })

  it('the cancel of a connection of a worker that failed to start ends no other worker', async () => {
    const terminatedWorkerIndexes: number[] = []
    let createCount = 0
    const pool = createWorkerConnectPool({
      maxCount: 2,
      createWorker: async index => {
        createCount++
        if (createCount === 1) {
          throw new Error('[test] start failed')
        }
        return new WorkerMock(index, [], terminatedWorkerIndexes)
      },
    })
    const connectionFailed = pool.connect(
      'a',
      new MessageChannel().port1,
      () => {},
    )
    pool.connect('b', new MessageChannel().port1, () => {})
    await waitMicrotasks()
    connectionFailed.abort()
    await pool.terminate()
    expect(terminatedWorkerIndexes).toEqual([1])
  })

  it('terminate resolves when a worker fails to start while the pool ends it', async () => {
    const start = new ManualPromise<IWorker>()
    let terminateCount = 0
    const pool = createWorkerConnectPool({
      maxCount: 1,
      createWorker: () => start.promise,
    })
    pool.connect('a', new MessageChannel().port1, () => {
      terminateCount++
    })
    const terminated = pool.terminate()
    start.reject(new Error('[test] start failed'))
    await terminated
    expect(terminateCount).toBe(1)
  })

  it('a worker that reports an error is ended at once with that error, and the connection that waits gets another one', async () => {
    const workers: WorkerMock[] = []
    const terminatedWorkerIndexes: number[] = []
    const terminateErrors: unknown[] = []
    const pool = createWorkerConnectPool({
      maxCount: 1,
      createWorker: index => {
        const worker = new WorkerMock(index, [], terminatedWorkerIndexes)
        workers.push(worker)
        return worker
      },
    })
    function connect(connectionName: string) {
      pool.connect(connectionName, new MessageChannel().port1, error => {
        terminateErrors.push(error)
      })
    }
    connect('a')
    connect('b')
    await waitMicrotasks()
    expect(workers.length).toBe(1)
    const workerError = new Error('[test] worker error')
    workers[0].emitError(workerError)
    await waitMicrotasks()
    expect(terminatedWorkerIndexes).toEqual([0])
    expect(terminateErrors).toStrictEqual([workerError])
    expect(workers.length).toBe(2)
    // The end of the pool is no error of the worker
    await pool.terminate()
    expect(terminateErrors).toStrictEqual([workerError, undefined])
  })

  it('errors', () => {
    function createPool(maxCount: number) {
      return () =>
        createWorkerConnectPool({
          maxCount,
          createWorker: index => new WorkerMock(index, [], []),
        })
    }
    expect(createPool(0)).toThrow(
      '[createWorkerConnectPool] maxCount (0) should be an integer >= 1',
    )
    expect(createPool(1.5)).toThrow('maxCount (1.5)')
    expect(createPool(NaN)).toThrow('maxCount (NaN)')
    expect(createPool(Infinity)).toThrow('maxCount (Infinity)')
  })
})

/**
 * A worker that runs nothing. It records the name of each connection that it gets,
 * followed by its own index, and its index when it is ended,
 * and reports an error when a test calls emitError
 */
class WorkerMock implements IWorker {
  readonly #index: number
  readonly #served: string[]
  readonly #terminatedWorkerIndexes: number[]
  readonly #errorListeners = new Set<(value: any) => void>()

  constructor(
    index: number,
    served: string[],
    terminatedWorkerIndexes: number[],
  ) {
    this.#index = index
    this.#served = served
    this.#terminatedWorkerIndexes = terminatedWorkerIndexes
  }

  postMessage({ connectionName }: WorkerConnectRequest): void {
    this.#served.push(`${connectionName}${this.#index}`)
  }

  on(event: string, listener: (value: any) => void): this {
    if (event === 'error') {
      this.#errorListeners.add(listener)
    }
    return this
  }

  off(event: string, listener: (value: any) => void): this {
    if (event === 'error') {
      this.#errorListeners.delete(listener)
    }
    return this
  }

  /** Reports the error to the error listeners, as a real worker does at a failure */
  emitError(error: Error): void {
    this.#errorListeners.forEach(listener => {
      listener(error)
    })
  }

  async terminate(): Promise<void> {
    this.#terminatedWorkerIndexes.push(this.#index)
  }
}

/** The workers that the pool ended, and the connections that it told of it, in their order */
type ExpectedTerminations = {
  workerIndexes: number[]
  connectionNames: string[]
}
