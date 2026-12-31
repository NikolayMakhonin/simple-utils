import { delay } from 'src/common/async/wait/delay'
import { createWorkerFunctionServer } from '../function/createWorkerFunctionServer'
import { workerRequest } from '../request/workerRequest'
import { workerRequestHandler } from '../request/workerRequestHandler'
import type { WorkerEventFire } from '../types'
import { workerServerRegister, workerServerStart } from '../workerServerStart'
import type {
  WorkerFunctionTestBusyEvent,
  WorkerFunctionTestBusyInput,
  WorkerFunctionTestBusyOutput,
  WorkerFunctionTestEvent,
  WorkerFunctionTestInput,
  WorkerFunctionTestMultiplyRequest,
  WorkerFunctionTestMultiplyResponse,
  WorkerFunctionTestOutput,
} from './types'

const workerId = Math.random().toString(36).substring(2)

const sum = createWorkerFunctionServer<
  WorkerFunctionTestInput,
  WorkerFunctionTestOutput,
  WorkerFunctionTestEvent,
  WorkerFunctionTestEvent
>({
  async func({ data, eventBus, abortSignal }) {
    const { a, b, steps, stepTime } = data.data
    let completedSteps = 0

    workerRequestHandler<
      WorkerFunctionTestMultiplyRequest,
      WorkerFunctionTestMultiplyResponse
    >(eventBus, requestData => ({
      data: {
        product: requestData.data.x * requestData.data.y,
        workerId,
      },
    }))

    for (let i = 0; i < steps; i++) {
      await delay(stepTime, abortSignal)
      completedSteps++
      void eventBus.emit({
        type: 'event',
        data: { data: { progress: completedSteps / steps, workerId } },
      })
    }

    const multiplyResult = await workerRequest<
      WorkerFunctionTestMultiplyRequest,
      WorkerFunctionTestMultiplyResponse
    >(eventBus, { data: { x: a, y: b } }, { abortSignal })

    return {
      data: {
        result: a + b,
        completedSteps,
        workerId,
        product: multiplyResult.data.product,
      },
    }
  },
})

let busyStartCount = 0

/**
 * Holds the worker synchronously for the given time, as a long computation does,
 * so that the messages that reach the worker meanwhile wait until it returns
 */
const busy = createWorkerFunctionServer<
  WorkerFunctionTestBusyInput,
  WorkerFunctionTestBusyOutput,
  never,
  WorkerFunctionTestBusyEvent
>({
  func({ data, eventBus }) {
    busyStartCount++
    void eventBus.emit({ type: 'event', data: { data: null } })
    const timeEnd = performance.now() + data.data.holdTime
    while (performance.now() < timeEnd) {
      // Returns to the event loop exclusively at the end
    }
    return {
      data: { workerId, startCount: busyStartCount },
    }
  },
})

/**
 * Throws an error from a timer, where no call can catch it, and never returns,
 * so that exclusively the fatal error of the worker ends the connection
 */
const fatal = createWorkerFunctionServer<null, null>({
  func() {
    setTimeout(() => {
      throw new Error('[test] fatal')
    }, 0)
    return new Promise<never>(() => {})
  },
})

/** Throws an error, as a function that fails does, so that its call ends while its worker stays usable */
const throws = createWorkerFunctionServer<null, null>({
  func() {
    throw new Error('[test] function')
  },
})

/**
 * Throws from its listener of the events of the client, and waits for the end of its call,
 * so that exclusively the error of the listener ends the call
 */
const listenerThrows = createWorkerFunctionServer<
  null,
  null,
  WorkerEventFire<null>
>({
  func({ eventBus, abortSignal }) {
    eventBus.subscribe(() => {
      throw new Error('[test] listener')
    })
    return new Promise<never>((_resolve, reject) => {
      abortSignal.subscribe(reject)
    })
  },
})

/**
 * Leaves a rejected promise without a handler and never returns,
 * so that exclusively the fatal error of the worker ends the connection
 */
const unhandledRejection = createWorkerFunctionServer<null, null>({
  func() {
    void Promise.reject(new Error('[test] unhandled rejection'))
    return new Promise<never>(() => {})
  },
})

/** Leaves a rejected promise without a handler too, but only when its call has ended, so that the worker serves no call */
const lateRejection = createWorkerFunctionServer<null, null>({
  func() {
    setTimeout(() => {
      void Promise.reject(new Error('[test] late rejection'))
    }, 50)
    return { data: null }
  },
})

/**
 * Ends its thread at once, so that no message tells the client of the end,
 * as when a thread runs out of memory. Works exclusively in Node.js
 */
const exit = createWorkerFunctionServer<null, null>({
  func: () => process.exit(1),
})

workerServerRegister({
  sum,
  busy,
  fatal,
  throws,
  listenerThrows,
  unhandledRejection,
  lateRejection,
  exit,
})

workerServerStart()
