import {
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { waitObservable } from 'src/common/rx'
import {
  WorkerClientRequestType,
  type WorkerEvent,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from '../types'
import { createWorkerFunctionServer } from './createWorkerFunctionServer'
import {
  WorkerFunctionRequestType,
  WorkerFunctionResponseType,
  type WorkerFunctionServer,
  type WorkerFunctionServerOptions,
} from './types'

type TestEvent = WorkerEvent<number>
type TestFunc = WorkerFunctionServer<string, number, TestEvent, TestEvent>
type TestOptions = WorkerFunctionServerOptions<string, TestEvent, TestEvent>

const MESSAGE_CONNECTED = { type: WorkerServerResponseType.connected }
const MESSAGE_CLOSE = { type: WorkerServerResponseType.close }
const MESSAGE_LATE_ERROR =
  '[createWorkerFunctionServer] error after the end of the call'
const REQUEST_CLOSE = { type: WorkerClientRequestType.close }
const REQUEST_INPUT = createRequest({
  type: WorkerFunctionRequestType.input,
  data: 'input',
})
const EVENT: TestEvent = { type: 'event', data: { data: 1 } }
const REQUEST_EVENT = createRequest({
  type: WorkerFunctionRequestType.event,
  data: EVENT,
})

function createRequest(data: unknown) {
  return { type: WorkerClientRequestType.data, data: { data } }
}

/** What the caller gets, without the transfer list */
function createResponse(type: WorkerFunctionResponseType, data: unknown) {
  return {
    type: WorkerServerResponseType.data,
    data: { data: { type, data } },
  }
}

function createError(props: { name?: string; message?: string }) {
  return { type: WorkerServerResponseType.error, error: { props } }
}

/** The response by which the caller learns that func has ended with an error */
function createResponseError(props: { name?: string; message?: string }) {
  return {
    type: WorkerServerResponseType.data,
    data: {
      data: { type: WorkerFunctionResponseType.error, error: { props } },
    },
  }
}

describe('createWorkerFunctionServer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Opens a connection to func, and lets the test play the caller by the other port */
  function connect(func: TestFunc) {
    const { port1, port2 } = new MessageChannel()
    const messages: unknown[] = []
    const closed = new ManualPromise()
    port2.addEventListener(
      'message',
      ({ data }: MessageEvent<WorkerServerResponse<unknown>>) => {
        messages.push(data)
        if (data.type === WorkerServerResponseType.close) {
          closed.resolve()
        }
      },
    )
    port2.start()
    createWorkerFunctionServer({ func })(port1)
    return {
      port: port2,
      /** Waits for the end of the connection, and gives all the messages that the caller has got */
      getMessages: async (): Promise<unknown[]> => {
        await closed.promise
        return messages
      },
    }
  }

  /** A function that never ends */
  function endless(): Promise<never> {
    return new Promise(() => {})
  }

  it('runs func with the input and sends its output', async () => {
    const buffer = new ArrayBuffer(1)
    const func = vi.fn<TestFunc>(({ data }) => ({
      data: data.data.length,
      transferList: [buffer],
    }))
    const { port, getMessages } = connect(func)
    port.postMessage({
      type: WorkerClientRequestType.data,
      data: {
        data: { type: WorkerFunctionRequestType.input, data: 'input' },
        transferList: ['list'],
      },
    })
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponse(WorkerFunctionResponseType.output, 5),
      MESSAGE_CLOSE,
    ])
    expect(buffer.byteLength).toBe(0)
    expect(func).toHaveBeenCalledTimes(1)
    const [{ data, abortSignal, eventBus }] = func.mock.calls[0]
    expect(data).toEqual({ data: 'input', transferList: ['list'] })
    expect(eventBus.abortSignal).toBe(abortSignal)
    expect(abortSignal.reason).toEqual(
      new AbortError('[createWorkerFunctionServer] the function has ended'),
    )
  })

  it('func and the caller can send each other events until func ends', async () => {
    const buffer = new ArrayBuffer(1)
    const received: TestEvent[] = []
    let eventBus!: TestOptions['eventBus']
    const { port, getMessages } = connect(async options => {
      ;({ eventBus } = options)
      const unsubscribe = eventBus.subscribe(event => {
        received.push(event)
      })
      void eventBus.emit({
        type: 'event',
        data: { data: 2, transferList: [buffer] },
      })
      await waitObservable(eventBus)
      unsubscribe()
      await waitObservable(eventBus)
      void eventBus.emit({ type: 'responseError', requestId: 1 } as TestEvent)
      return { data: 3 }
    })
    for (const request of [
      REQUEST_INPUT,
      REQUEST_EVENT,
      REQUEST_EVENT,
      REQUEST_EVENT,
    ]) {
      port.postMessage(request)
    }
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponse(WorkerFunctionResponseType.event, {
        type: 'event',
        data: { data: 2 },
      }),
      createResponse(WorkerFunctionResponseType.event, {
        type: 'responseError',
        requestId: 1,
      }),
      createResponse(WorkerFunctionResponseType.output, 3),
      MESSAGE_CLOSE,
    ])
    expect(buffer.byteLength).toBe(0)
    expect(received).toEqual([EVENT])
    expect(() => eventBus.emit(EVENT)).not.toThrow()
  })

  it('an event that the caller has sent before the end of func does not come after it', async () => {
    const listener = vi.fn()
    const { port, getMessages } = connect(({ eventBus }) => {
      eventBus.subscribe(listener)
      return { data: 1 }
    })
    port.postMessage(REQUEST_INPUT)
    port.postMessage(REQUEST_EVENT)
    await getMessages()
    expect(listener).not.toHaveBeenCalled()
  })

  it.each([
    [
      'throws',
      (error: Error) => {
        throw error
      },
    ],
    ['rejects', (error: Error) => Promise.reject(error)],
  ])('if func %s, the caller gets the error', async (_, fail) => {
    const error = new Error('[test] func')
    let abortSignal!: IAbortSignalFast
    const { port, getMessages } = connect(options => {
      ;({ abortSignal } = options)
      return fail(error)
    })
    port.postMessage(REQUEST_INPUT)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponseError({ message: error.message }),
      MESSAGE_CLOSE,
    ])
    expect(abortSignal.reason).toBe(error)
  })

  it('if the output cannot be sent, the caller gets the error of the send', async () => {
    const { port, getMessages } = connect(
      () => ({ data: () => {} }) as unknown as { data: number },
    )
    port.postMessage(REQUEST_INPUT)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponseError({ name: 'DataCloneError' }),
      MESSAGE_CLOSE,
    ])
  })

  it('an error of a listener of func ends the call', async () => {
    const error = new Error('[test] listener')
    let abortSignal!: IAbortSignalFast
    const { port, getMessages } = connect(options => {
      ;({ abortSignal } = options)
      options.eventBus.subscribe(() => {
        throw error
      })
      return endless()
    })
    port.postMessage(REQUEST_INPUT)
    port.postMessage(REQUEST_EVENT)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createError({ message: error.message }),
      MESSAGE_CLOSE,
    ])
    expect(abortSignal.reason).toBe(error)
  })

  it.each([
    [
      'a second input',
      REQUEST_INPUT,
      '[createWorkerFunctionServer] already running',
    ],
    [
      'an unknown request',
      createRequest({ type: 'other' }),
      '[createWorkerFunctionServer] unexpected request: {"type":"other"}',
    ],
    [
      'an unknown event',
      { type: 'other' },
      '[createWorkerFunctionServer] unexpected event: {"type":"other"}',
    ],
  ])('%s ends the call with an error', async (_, request, message) => {
    const func = vi.fn<TestFunc>(endless)
    const { port, getMessages } = connect(func)
    port.postMessage(REQUEST_INPUT)
    port.postMessage(request)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createError({ name: 'WorkerError', message }),
      MESSAGE_CLOSE,
    ])
    expect(func).toHaveBeenCalledTimes(1)
  })

  it('a caller that closes the connection before the input ends it at once', async () => {
    const func = vi.fn<TestFunc>(endless)
    const { port, getMessages } = connect(func)
    port.postMessage(REQUEST_CLOSE)
    expect(await getMessages()).toEqual([MESSAGE_CONNECTED, MESSAGE_CLOSE])
    expect(func).not.toHaveBeenCalled()
  })

  it('a caller that closes the connection while func runs aborts its signal, and gets everything that func still sends', async () => {
    let abortSignal!: IAbortSignalFast
    const { port, getMessages } = connect(async options => {
      ;({ abortSignal } = options)
      await new Promise<void>(resolve => {
        abortSignal.subscribe(() => {
          resolve()
        })
      })
      void options.eventBus.emit(EVENT)
      return { data: 1 }
    })
    port.postMessage(REQUEST_INPUT)
    port.postMessage(REQUEST_CLOSE)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponse(WorkerFunctionResponseType.event, EVENT),
      createResponse(WorkerFunctionResponseType.output, 1),
      MESSAGE_CLOSE,
    ])
    expect(abortSignal.reason).toEqual(
      new AbortError(
        '[createWorkerFunctionServer] the caller has cancelled the call or is gone',
      ),
    )
  })

  it.each([
    [new Error('[test] cleanup'), 'goes', 1],
    [new AbortError('[test] aborted'), 'does not go', 0],
  ])(
    'the error "%s" with which func ends after a cancel %s to the console',
    async (error, _, logCount) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue()
      const { port, getMessages } = connect(
        ({ abortSignal }) =>
          new Promise((_resolve, reject) => {
            abortSignal.subscribe(() => {
              reject(error)
            })
          }),
      )
      port.postMessage(REQUEST_INPUT)
      port.postMessage(REQUEST_CLOSE)
      await getMessages()
      expect(consoleError.mock.calls).toEqual(
        Array.from({ length: logCount }, () => [MESSAGE_LATE_ERROR, error]),
      )
    },
  )

  it('the error of an asynchronous listener that comes after the output of func goes to the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const error = new Error('[test] listener')
    const callEnded = new ManualPromise()
    const { port, getMessages } = connect(async ({ eventBus }) => {
      eventBus.subscribe(async () => {
        await callEnded.promise
        throw error
      })
      await waitObservable(eventBus)
      return { data: 1 }
    })
    port.postMessage(REQUEST_INPUT)
    port.postMessage(REQUEST_EVENT)
    expect(await getMessages()).toMatchObject([
      MESSAGE_CONNECTED,
      createResponse(WorkerFunctionResponseType.output, 1),
      MESSAGE_CLOSE,
    ])
    expect(consoleError).not.toHaveBeenCalled()
    callEnded.resolve()
    await waitMicrotasks()
    expect(consoleError.mock.calls).toEqual([[MESSAGE_LATE_ERROR, error]])
  })

  it('the error of a listener that ends the call does not go to the console when func rejects with it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const { port, getMessages } = connect(({ abortSignal, eventBus }) => {
      eventBus.subscribe(() => {
        throw new Error('[test] listener')
      })
      return new Promise((_resolve, reject) => {
        abortSignal.subscribe(reject)
      })
    })
    port.postMessage(REQUEST_INPUT)
    port.postMessage(REQUEST_EVENT)
    await getMessages()
    await waitMicrotasks()
    expect(consoleError).not.toHaveBeenCalled()
  })
})
