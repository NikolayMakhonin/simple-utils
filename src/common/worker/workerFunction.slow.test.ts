import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { createWorkerFunctionClient } from './function/createWorkerFunctionClient'
import { workerRequest } from './request/workerRequest'
import { workerRequestHandler } from './request/workerRequestHandler'
import { createWorkerConnectPool } from './connect/createWorkerConnectPool'
import type {
  WorkerFunctionTestBusyEvent,
  WorkerFunctionTestBusyInput,
  WorkerFunctionTestBusyOutput,
  WorkerFunctionTestEvent,
  WorkerFunctionTestInput,
  WorkerFunctionTestMultiplyRequest,
  WorkerFunctionTestMultiplyResponse,
  WorkerFunctionTestOutput,
} from './-test/types'
import { createWorkerVite } from './create/createWorkerVite'
import { createWorkerWeb } from './create/createWorkerWeb'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import type { IWorker } from './create/types'
import {
  WorkerClientRequestType,
  WorkerClientResponseType,
  WorkerClientStatus,
  type WorkerConnect,
  type WorkerEventFire,
} from './types'
import { WorkerErrorType } from './WorkerError'
import { WorkerClient } from './WorkerClient'
import { createConnectDirect } from './-test/createConnectDirect'
import {
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
} from './function/types'

const STEP_TIME = 100
const TOTAL_STEPS = 10
const WORKER_COUNT = 3
const TASKS_PER_WORKER = 2
// Long enough for a test to call the worker again while busy holds it
const BUSY_HOLD_TIME = 1000

const pool = createWorkerConnectPool({
  createWorker: createTestWorker,
  maxCount: WORKER_COUNT,
})

function createTestWorker() {
  return createWorkerOfScript(new URL('./-test/worker.ts', import.meta.url))
}

function createWorkerOfScript(url: URL) {
  // Node.js has no Worker, so there the worker runs through Vite in a worker thread.
  // In browsers it runs as a web worker
  return typeof Worker === 'undefined'
    ? createWorkerVite(url)
    : createWorkerWeb(url)
}

/** Calls busy, the function of the test worker that holds its worker synchronously */
function createBusy(connect: WorkerConnect) {
  return createWorkerFunctionClient<
    WorkerFunctionTestBusyInput,
    WorkerFunctionTestBusyOutput,
    never,
    WorkerFunctionTestBusyEvent
  >({ connect, connectionName: 'busy' })
}

/** Starts a call of busy and waits until the call holds the worker */
async function startBusy(
  busy: WorkerFunctionTestBusyClient,
  holdTime: number,
  abortSignal?: null | IAbortSignalFast,
) {
  const call = busy({ data: { data: { holdTime } }, abortSignal })
  const started = new ManualPromise()
  call.subscribe(() => {
    started.resolve()
  })
  await call.start()
  await started.promise
  return call
}

type WorkerFunctionTestBusyClient = ReturnType<typeof createBusy>

/**
 * Sends the inputs to the function of connectionName in the worker
 * through createConnectDirect, and gives the errors that the client got
 * until the connection closed
 */
async function sendInputsDirect(
  worker: IWorker,
  connectionName: string,
  inputs: unknown[],
) {
  const client = new WorkerClient<
    WorkerFunctionRequest<unknown, never>,
    WorkerFunctionResponse<unknown, never>
  >({ connectionName, connect: createConnectDirect(worker) })
  const errors: unknown[] = []
  const closed = new ManualPromise()
  client.subscribe(event => {
    if (event.type === WorkerClientResponseType.error) {
      errors.push(event.error)
    } else if (
      event.type === WorkerClientResponseType.status &&
      event.status === WorkerClientStatus.closed
    ) {
      closed.resolve()
    }
  })
  await client.connect()
  for (let i = 0; i < inputs.length; i++) {
    client.emit({
      type: WorkerClientRequestType.data,
      data: {
        data: { type: WorkerFunctionRequestType.input, data: inputs[i] },
      },
    })
  }
  await closed.promise
  return errors
}

/** Expects a call to end with a WorkerError, by which its caller knows that the function itself has not failed */
async function expectWorkerError(
  callEnd: Promise<unknown>,
  type: WorkerErrorType,
  text: string,
) {
  await expect(callEnd).rejects.toMatchObject({
    name: 'WorkerError',
    type,
    message: expect.stringContaining(text) as string,
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await pool.terminate()
})

const sum = createWorkerFunctionClient<
  WorkerFunctionTestInput,
  WorkerFunctionTestOutput,
  WorkerFunctionTestEvent,
  WorkerFunctionTestEvent
>({
  connect: pool.connect,
  connectionName: 'sum',
})

/** The ids of the workers that run a call of sum at this moment */
const sumWorkerIds = new Set<string>()

async function testSum(
  a: number,
  b: number,
  useAbort: boolean,
): Promise<string> {
  const abortController = useAbort ? new AbortControllerFast() : null
  const progressValues: number[] = []
  let workerId: string | null = null

  const call = sum({
    data: {
      data: { a, b, steps: TOTAL_STEPS, stepTime: STEP_TIME },
    },
    abortSignal: abortController?.signal,
  })

  call.subscribe(event => {
    if (event.type === 'event') {
      if (workerId == null) {
        workerId = event.data.data.workerId
        expect(sumWorkerIds).not.toContain(workerId)
        sumWorkerIds.add(workerId)
      }
      progressValues.push(event.data.data.progress)
      if (useAbort && event.data.data.progress >= 0.5) {
        abortController!.abort()
      }
    }
  })

  workerRequestHandler<
    WorkerFunctionTestMultiplyRequest,
    WorkerFunctionTestMultiplyResponse
  >(call, requestData => ({
    data: {
      product: requestData.data.x * requestData.data.y * 10,
      workerId: 'client',
    },
  }))

  await call.start()

  if (useAbort) {
    await expect(call.end()).rejects.toThrow(AbortError)
    expect(progressValues.length).toBeGreaterThanOrEqual(TOTAL_STEPS / 2)
    expect(progressValues.length).toBeLessThan(TOTAL_STEPS)
    expect(progressValues[progressValues.length - 1]).toBeGreaterThanOrEqual(
      0.5,
    )
    expect(progressValues[progressValues.length - 1]).toBeLessThan(1)
  } else {
    const serverMultiply = await workerRequest<
      WorkerFunctionTestMultiplyRequest,
      WorkerFunctionTestMultiplyResponse
    >(call, { data: { x: a + 1, y: b + 1 } })
    expect(serverMultiply.data.product).toBe((a + 1) * (b + 1))

    const result = await call.end()
    expect(result.data.result).toBe(a + b)
    expect(result.data.workerId).toBe(workerId)
    expect(result.data.completedSteps).toBe(TOTAL_STEPS)
    expect(result.data.product).toBe(a * b * 10)
    expect(progressValues).toHaveLength(TOTAL_STEPS)
    expect(progressValues[0]).toBe(1 / TOTAL_STEPS)
    expect(progressValues[progressValues.length - 1]).toBe(1)
    for (let i = 1; i < progressValues.length; i++) {
      expect(progressValues[i]).toBeGreaterThan(progressValues[i - 1])
    }
  }

  expect(workerId).not.toBeNull()
  sumWorkerIds.delete(workerId!)
  return workerId!
}

async function testParallel(useAbort: boolean) {
  const taskCount = WORKER_COUNT * TASKS_PER_WORKER
  const promises: Promise<string>[] = []
  for (let i = 0; i < taskCount; i++) {
    promises.push(testSum(i, i + 1, useAbort))
  }
  const workerIds = await Promise.all(promises)
  // A cancelled call ends its worker, so each of these calls gets a worker of its own
  expect(new Set(workerIds).size).toBe(useAbort ? taskCount : WORKER_COUNT)
}

describe('workerFunction', () => {
  it('base', async () => {
    await testParallel(false)
  })

  it('abort', async () => {
    await testParallel(true)
  })

  it('calls that follow one another run in one worker', async () => {
    const workerId = await testSum(1, 2, false)
    expect(await testSum(3, 4, false)).toBe(workerId)
  })

  it('a call of a name that the worker lacks ends with the error of the worker', async () => {
    const missing = createWorkerFunctionClient<null, null>({
      connect: pool.connect,
      connectionName: 'missing',
    })
    await expectWorkerError(
      missing({ data: { data: null } }).end(),
      WorkerErrorType.closed,
      'no handler for connectionName missing',
    )
  })

  it('a call ends with the error of a worker that fails to start', async () => {
    async function test(createWorker: () => Promise<IWorker>) {
      const poolFailing = createWorkerConnectPool({ createWorker, maxCount: 1 })
      try {
        const busy = createBusy(poolFailing.connect)
        await expectWorkerError(
          busy({ data: { data: { holdTime: 0 } } }).end(),
          WorkerErrorType.fatalError,
          '[test] start failed',
        )
      } finally {
        await poolFailing.terminate()
      }
    }

    await test(() => Promise.reject(new Error('[test] start failed')))
    await test(() => {
      throw new Error('[test] start failed')
    })
  })

  it('a call to a worker whose script fails to load ends with an error', async () => {
    const poolMissing = createWorkerConnectPool({
      createWorker: () =>
        // fallow-ignore-next-line unresolved-import -- missing on purpose: the test checks the error of a worker whose script is missing
        createWorkerOfScript(new URL('./-test/missing.ts', import.meta.url)),
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolMissing.connect)
      // In browsers the pool ends the worker at its error event and gives the call that error.
      // In Node.js createWorkerVite rejects, and the call gets its error
      await expectWorkerError(
        busy({ data: { data: { holdTime: 0 } } }).end(),
        WorkerErrorType.fatalError,
        typeof Worker === 'undefined'
          ? 'missing.ts'
          : 'error event without a message',
      )
    } finally {
      await poolMissing.terminate()
    }
  })

  it('a call to a worker that fails while it runs, also by a rejection that nothing handles, ends with the error of the worker, and the call that waits gets a new worker', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })

    async function test(connectionName: string, message: string) {
      const failingEnd = createWorkerFunctionClient<null, null>({
        connect: poolSingle.connect,
        connectionName,
      })({ data: { data: null } }).end()
      const waitingEnd = createBusy(poolSingle.connect)({
        data: { data: { holdTime: 0 } },
      }).end()
      // Whichever reaches the call first, the message of the worker or the error event
      // at which the pool ends the worker, it holds the error of the worker
      await expectWorkerError(failingEnd, WorkerErrorType.fatalError, message)
      expect((await waitingEnd).data.startCount).toBe(1)
    }

    try {
      await test('fatal', '[test] fatal')
      await test('unhandledRejection', '[test] unhandled rejection')
    } finally {
      await poolSingle.terminate()
    }
  })

  it('a rejection that nothing handles also ends a worker that serves no call, and the next call gets a new one', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const resultBefore = await busy({ data: { data: { holdTime: 0 } } }).end()
      await createWorkerFunctionClient<null, null>({
        connect: poolSingle.connect,
        connectionName: 'lateRejection',
      })({ data: { data: null } }).end()
      await vi.waitFor(
        () => {
          expect(consoleError).toHaveBeenCalledWith(
            '[createWorkerConnectPool] a worker that serves no connection has failed',
            expect.objectContaining({
              message: expect.stringContaining(
                '[test] late rejection',
              ) as string,
            }),
          )
        },
        { timeout: 10_000 },
      )
      const resultAfter = await busy({ data: { data: { holdTime: 0 } } }).end()
      expect(resultAfter.data.workerId).not.toBe(resultBefore.data.workerId)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('a call through a connector that throws ends with its error and leaves no subscription', async () => {
    const abortSignal = new AbortSignalMock()
    const busy = createBusy(() => {
      throw new Error('[test] connect failed')
    })
    await expectWorkerError(
      busy({ data: { data: { holdTime: 0 } }, abortSignal }).end(),
      WorkerErrorType.closed,
      '[test] connect failed',
    )
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('a call whose input cannot be cloned ends with the error of the send and frees its worker', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const abortSignal = new AbortSignalMock()
      const callFailed = createWorkerFunctionClient<() => void, null>({
        connect: poolSingle.connect,
        connectionName: 'busy',
      })({ data: { data: () => {} }, abortSignal })
      const error = { name: 'DataCloneError' }
      await expect(callFailed.start()).rejects.toMatchObject(error)
      await expect(callFailed.end()).rejects.toMatchObject(error)
      expect(abortSignal.subscriptionCount).toBe(0)

      // The next call would wait forever for a worker that the failed one still holds
      const nextResult = await createBusy(poolSingle.connect)({
        data: { data: { holdTime: 0 } },
      }).end()
      expect(nextResult.data.startCount).toBe(1)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('a fatal error of the worker, also a rejection that nothing handles, reaches the client once, with the place where its error was created, and fires the error event of the worker', async () => {
    async function test(connectionName: string, message: string) {
      const worker = await createTestWorker()
      try {
        const workerError = new ManualPromise<Error>()
        worker.on('error', error => {
          workerError.resolve(error)
        })
        const errors = await sendInputsDirect(worker, connectionName, [null])
        expect(errors).toHaveLength(1)
        expect(errors[0]).toMatchObject({
          name: 'WorkerError',
          type: WorkerErrorType.fatalError,
          cause: {
            message,
            // The client also learns where in the script of the worker the error was created
            stack: expect.stringContaining('worker.ts:') as string,
          },
        })
        expect((await workerError.promise).message).toContain(message)
      } finally {
        await worker.terminate()
      }
    }

    await test('fatal', '[test] fatal')
    await test('unhandledRejection', '[test] unhandled rejection')
  })

  it('a second input of a call ends its connection with an error', async () => {
    const input: WorkerFunctionTestInput = {
      a: 1,
      b: 2,
      steps: TOTAL_STEPS,
      stepTime: STEP_TIME,
    }
    const worker = await createTestWorker()
    try {
      const errors = await sendInputsDirect(worker, 'sum', [input, input])
      expect(errors).toHaveLength(1)
      expect((errors[0] as Error).message).toBe(
        '[createWorkerFunctionServer] already running',
      )
    } finally {
      await worker.terminate()
    }
  })

  it('a call cancelled while it waits for a busy worker ends at once and never starts there', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const callRunning = await startBusy(busy, BUSY_HOLD_TIME)
      let isRunningEnded = false
      const runningEnd = callRunning.end().then(result => {
        isRunningEnded = true
        return result
      })

      const abortController = new AbortControllerFast()
      const cancelledEnd = busy({
        data: { data: { holdTime: 0 } },
        abortSignal: abortController.signal,
      }).end()
      abortController.abort()
      await expect(cancelledEnd).rejects.toThrow(AbortError)
      expect(isRunningEnded).toBe(false)

      const runningResult = await runningEnd
      const nextResult = await busy({ data: { data: { holdTime: 0 } } }).end()
      expect(nextResult.data.workerId).toBe(runningResult.data.workerId)
      expect(nextResult.data.startCount).toBe(runningResult.data.startCount + 1)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('a cancelled call ends its worker at once, and the first call that still waits gets a new worker', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const abortControllerRunning = new AbortControllerFast()
      const callRunning = await startBusy(
        busy,
        BUSY_HOLD_TIME,
        abortControllerRunning.signal,
      )
      const abortControllerWaiting = new AbortControllerFast()
      const waitingCancelledEnd = busy({
        data: { data: { holdTime: 0 } },
        abortSignal: abortControllerWaiting.signal,
      }).end()
      const waitingEnd = busy({ data: { data: { holdTime: 0 } } }).end()
      abortControllerWaiting.abort()
      abortControllerRunning.abort()
      await expect(waitingCancelledEnd).rejects.toThrow(AbortError)
      // The function busy ignores the cancel, so exclusively the end of its worker stops it before its output
      await expect(callRunning.end()).rejects.toThrow(AbortError)
      expect((await waitingEnd).data.startCount).toBe(1)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('a call leaves no subscription on its abort signal when it ends', async () => {
    const abortSignal = new AbortSignalMock()
    const busy = createBusy(pool.connect)
    await busy({ data: { data: { holdTime: 0 } }, abortSignal }).end()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('an error of a listener of the function ends its call with that error and its worker, because the function can still run', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const listenerThrows = createWorkerFunctionClient<
        null,
        null,
        WorkerEventFire<null>
      >({ connect: poolSingle.connect, connectionName: 'listenerThrows' })
      const resultBefore = await busy({ data: { data: { holdTime: 0 } } }).end()
      const call = listenerThrows({ data: { data: null } })
      await call.start()
      void call.emit({ type: 'event', data: { data: null } })
      await expect(call.end()).rejects.toThrow('[test] listener')
      const resultAfter = await busy({ data: { data: { holdTime: 0 } } }).end()
      expect(resultAfter.data.workerId).not.toBe(resultBefore.data.workerId)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('an error that the function throws ends its call with that error, and the worker serves the next call', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const throws = createWorkerFunctionClient<null, null>({
        connect: poolSingle.connect,
        connectionName: 'throws',
      })
      const resultBefore = await busy({ data: { data: { holdTime: 0 } } }).end()
      // It is no WorkerError, by which the caller would take the worker for the cause
      await expect(
        throws({ data: { data: null } }).end(),
      ).rejects.toMatchObject({ name: 'Error', message: '[test] function' })
      const resultAfter = await busy({ data: { data: { holdTime: 0 } } }).end()
      expect(resultAfter.data.workerId).toBe(resultBefore.data.workerId)
    } finally {
      await poolSingle.terminate()
    }
  })

  it('an error of a listener of the call ends the call with that error', async () => {
    const call = sum({
      data: {
        data: { a: 1, b: 2, steps: TOTAL_STEPS, stepTime: STEP_TIME },
      },
    })
    call.subscribe(() => {
      throw new Error('[test] listener of the call')
    })
    await expect(call.end()).rejects.toThrow('[test] listener of the call')
  })

  it('a call that an error of its listener ends while its function still runs ends its worker, and the next call gets a new one', async () => {
    const poolSingle = createWorkerConnectPool({
      createWorker: createTestWorker,
      maxCount: 1,
    })
    try {
      const busy = createBusy(poolSingle.connect)
      const call = busy({ data: { data: { holdTime: BUSY_HOLD_TIME } } })
      // The function busy emits an event at its start, and then holds its worker
      call.subscribe(() => {
        throw new Error('[test] listener of the call')
      })
      await expect(call.end()).rejects.toThrow('[test] listener of the call')
      // In the worker of the first call, which has started busy once, this would be the second start
      const nextResult = await busy({ data: { data: { holdTime: 0 } } }).end()
      expect(nextResult.data.startCount).toBe(1)
    } finally {
      await poolSingle.terminate()
    }
  })
})
