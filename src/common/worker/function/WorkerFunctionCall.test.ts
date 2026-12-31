import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { Subject } from 'src/common/rx'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import {
  WorkerClientRequestType,
  type WorkerClientResponse,
  WorkerClientResponseType,
  WorkerClientStatus,
  type WorkerEvent,
} from '../types'
import { serializeError } from '../serializeError'
import type { IWorkerClient } from '../WorkerClient'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import {
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
  WorkerFunctionResponseType,
} from './types'
import { WorkerFunctionCall } from './WorkerFunctionCall'

type TestEvent = WorkerEvent<number>
type TestResponse = WorkerFunctionResponse<number, TestEvent>
type TestClient = IWorkerClient<
  WorkerFunctionRequest<string, TestEvent>,
  TestResponse
>

const INPUT = { data: 'input', transferList: [new ArrayBuffer(1)] }
const INPUT_REQUEST = {
  type: WorkerClientRequestType.data,
  data: {
    data: { type: WorkerFunctionRequestType.input, data: 'input' },
    transferList: INPUT.transferList,
  },
}
const OUTPUT_RESPONSE = { type: WorkerFunctionResponseType.output, data: 5 }

describe('WorkerFunctionCall', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Creates a call through a client whose other side the test plays */
  function createCall(abortSignal?: null | IAbortSignalFast) {
    const events = new Subject<WorkerClientResponse<TestResponse>>()
    const connected = new ManualPromise()
    const client = {
      status: WorkerClientStatus.disconnected,
      subscribe: listener => events.subscribe(listener),
      emit: vi.fn<TestClient['emit']>(),
      connect: vi.fn<TestClient['connect']>(() => connected.promise),
      close: vi.fn<TestClient['close']>(() => Promise.resolve()),
      abort: vi.fn<TestClient['abort']>(() => Promise.resolve()),
    } satisfies TestClient
    const call = new WorkerFunctionCall<string, number, TestEvent, TestEvent>({
      client,
      input: INPUT,
      abortSignal,
    })
    return {
      call,
      client,
      connected,
      respond: (response: TestResponse): void => {
        void events.emit({
          type: WorkerClientResponseType.data,
          data: { data: response, transferList: [] },
        })
      },
      fail: (error: unknown): void => {
        void events.emit({ type: WorkerClientResponseType.error, error })
      },
      changeStatus: (status: WorkerClientStatus): void => {
        void events.emit({ type: WorkerClientResponseType.status, status })
      },
    }
  }

  it('start() connects once and sends the input, and end() gives the output', async () => {
    const abortSignal = new AbortSignalMock()
    const { call, client, connected, respond, changeStatus } =
      createCall(abortSignal)
    expect(client.connect).not.toHaveBeenCalled()
    let startedCount = 0
    const starts = [call.start(), call.start()].map(async start => {
      await start
      startedCount++
    })
    changeStatus(WorkerClientStatus.connecting)
    await waitMicrotasks()
    expect(startedCount).toBe(0)
    expect(client.emit).not.toHaveBeenCalled()
    changeStatus(WorkerClientStatus.connected)
    connected.resolve()
    await Promise.all(starts)
    expect(client.connect).toHaveBeenCalledTimes(1)
    expect(client.emit.mock.calls).toEqual([[INPUT_REQUEST]])

    expect(client.close).not.toHaveBeenCalled()
    expect(call.abortSignal.aborted).toBe(false)
    expect(abortSignal.subscriptionCount).toBe(1)
    respond(OUTPUT_RESPONSE)
    expect(client.close).toHaveBeenCalledTimes(1)
    expect(client.abort).not.toHaveBeenCalled()
    expect(call.abortSignal.reason).toEqual(
      new AbortError('[WorkerFunctionCall] the call has ended'),
    )
    expect(abortSignal.subscriptionCount).toBe(0)
    expect(await call.end()).toEqual({ data: 5, transferList: [] })
    expect(await call.end()).toEqual({ data: 5, transferList: [] })
    expect(client.emit).toHaveBeenCalledTimes(1)
  })

  it('end() starts the function, and only the first output counts', async () => {
    const { call, connected, respond, fail } = createCall()
    const end = call.end()
    connected.resolve()
    await waitMicrotasks()
    respond(OUTPUT_RESPONSE)
    respond({ ...OUTPUT_RESPONSE, data: 6 })
    fail(new Error('late'))
    expect(await end).toEqual({ data: 5, transferList: [] })
  })

  it('emit() sends events between start() and the end of the call. Before start() it throws, and after the end it does nothing', async () => {
    const { call, client, connected, respond } = createCall()
    const transferList = [new ArrayBuffer(1)]
    const event: TestEvent = { type: 'event', data: { data: 1, transferList } }
    expect(() => call.emit(event)).toThrow(
      '[WorkerFunctionCall] cannot emit before start()',
    )
    connected.resolve()
    await call.start()
    // The client can tell when the event is sent, or that it could not be sent
    const sent = Promise.resolve()
    client.emit.mockReturnValueOnce(sent)
    expect(call.emit(event)).toBe(sent)
    expect(client.emit).toHaveBeenLastCalledWith({
      type: WorkerClientRequestType.data,
      data: {
        data: { type: WorkerFunctionRequestType.event, data: event },
        transferList,
      },
    })
    // An event without data has no transfer list
    const eventError: TestEvent = {
      type: 'responseError',
      requestId: 1,
      error: serializeError('text'),
    }
    void call.emit(eventError)
    expect(client.emit).toHaveBeenLastCalledWith({
      type: WorkerClientRequestType.data,
      data: {
        data: { type: WorkerFunctionRequestType.event, data: eventError },
        transferList: null,
      },
    })
    respond(OUTPUT_RESPONSE)
    client.emit.mockClear()
    expect(call.emit(event)).toBeUndefined()
    expect(client.emit).not.toHaveBeenCalled()
  })

  it('gives the events of the function to the listeners until they unsubscribe', async () => {
    const { call, connected, respond } = createCall()
    const listener = vi.fn()
    const unsubscribe = call.subscribe(listener)
    connected.resolve()
    await call.start()
    const event: TestEvent = { type: 'event', data: { data: 1 } }
    respond({ type: WorkerFunctionResponseType.event, data: event })
    unsubscribe()
    respond({ type: WorkerFunctionResponseType.event, data: event })
    expect(listener.mock.calls).toEqual([[event]])
  })

  it.each([
    [
      'throws',
      (error: Error) => {
        throw error
      },
    ],
    ['rejects', (error: Error) => Promise.reject(error)],
  ])(
    'a listener that %s ends the call with its error',
    async (_, handleEvent) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue()
      const { call, client, connected, respond } = createCall()
      const error = new Error('[test] listener')
      call.subscribe(() => handleEvent(error))
      connected.resolve()
      await call.start()
      respond({
        type: WorkerFunctionResponseType.event,
        data: { type: 'event', data: { data: 1 } },
      })
      await expect(call.end()).rejects.toBe(error)
      expect(consoleError).not.toHaveBeenCalled()
      // The function can still run, so the call lets the connector end the worker
      expect(client.abort).toHaveBeenCalledTimes(1)
      expect(client.close).not.toHaveBeenCalled()
    },
  )

  it('an error of an asynchronous listener that comes after the output goes to the console, and the call keeps its output', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const { call, connected, respond } = createCall()
    const listenerEnd = new ManualPromise()
    call.subscribe(() => listenerEnd.promise)
    connected.resolve()
    await call.start()
    respond({
      type: WorkerFunctionResponseType.event,
      data: { type: 'event', data: { data: 1 } },
    })
    respond(OUTPUT_RESPONSE)
    const error = new Error('[test] listener')
    listenerEnd.reject(error)
    await waitMicrotasks()
    expect(consoleError.mock.calls).toEqual([
      ['[WorkerFunctionCall] error after the end of the call', error],
    ])
    expect(await call.end()).toEqual({ data: 5, transferList: [] })
  })

  it('an error that the function has thrown ends the call and releases the worker, also if end() is called later', async () => {
    const abortSignal = new AbortSignalMock()
    const { call, client, connected, respond, fail } = createCall(abortSignal)
    connected.resolve()
    await call.start()
    respond({
      type: WorkerFunctionResponseType.error,
      error: serializeError(new Error('[test] function')),
    })
    fail(new Error('late'))
    // The function has ended, so its worker can serve the next call
    expect(client.close).toHaveBeenCalledWith()
    expect(client.abort).not.toHaveBeenCalled()
    expect(call.abortSignal.reason).toMatchObject({
      message: '[test] function',
    })
    expect(abortSignal.subscriptionCount).toBe(0)
    // Without a handler, Node.js would report the rejection before the timer
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
    await expect(call.end()).rejects.toThrow('[test] function')
  })

  it('an error of the connection after the input ends the call, and lets the connector end the worker, whose function can still run', async () => {
    const { call, client, connected, fail } = createCall()
    connected.resolve()
    await call.start()
    const error = new Error('[test] connection')
    fail(error)
    expect(client.abort).toHaveBeenCalledTimes(1)
    expect(client.close).not.toHaveBeenCalled()
    expect(call.abortSignal.reason).toBe(error)
    await expect(call.end()).rejects.toBe(error)
  })

  it('an unknown response ends the call with an error', async () => {
    const { call, client, connected, respond } = createCall()
    connected.resolve()
    await call.start()
    respond({ type: 'other' } as unknown as TestResponse)
    await expect(call.end()).rejects.toThrow(
      new WorkerError(
        WorkerErrorType.messageError,
        '[WorkerFunctionCall] unexpected response: {"type":"other"}',
      ),
    )
    expect(client.abort).toHaveBeenCalledTimes(1)
  })

  it('the close of the connection ends the call with an error, or with the reason of the cancel', async () => {
    async function check(
      abortSignal: IAbortSignalFast | null,
      expectedError: Error,
      cancel?: () => void,
    ): Promise<void> {
      const { call, connected, changeStatus } = createCall(abortSignal)
      connected.resolve()
      await call.start()
      cancel?.()
      changeStatus(WorkerClientStatus.closing)
      changeStatus(WorkerClientStatus.closed)
      await expect(call.end()).rejects.toEqual(expectedError)
    }
    const errorClosed = new WorkerError(
      WorkerErrorType.closed,
      '[WorkerFunctionCall] worker closed',
    )
    await check(null, errorClosed)
    const abortController = new AbortControllerFast()
    await check(abortController.signal, errorClosed)
    const reason = new Error('[test] cancel')
    await check(abortController.signal, reason, () => {
      abortController.abort(reason)
    })
  })

  it('a cancel aborts the signal of the call at once, and the call waits for the function', async () => {
    const abortController = new AbortControllerFast()
    const { call, client, connected, respond } = createCall(
      abortController.signal,
    )
    connected.resolve()
    await call.start()
    const reason = new Error('[test] cancel')
    abortController.abort(reason)
    expect(call.abortSignal.reason).toBe(reason)
    expect(client.close).not.toHaveBeenCalled()
    respond(OUTPUT_RESPONSE)
    expect(await call.end()).toEqual({ data: 5, transferList: [] })
  })

  it.each([
    ['a cancel', true],
    ['an error of the worker', false],
  ])(
    'after %s while the connection opens, start() and end() reject at once, and the function never starts',
    async (_, isCancelled) => {
      const abortController = new AbortControllerFast()
      const { call, client, connected, fail } = createCall(
        abortController.signal,
      )
      const start = call.start()
      const error = new Error('[test] end')
      if (isCancelled) {
        abortController.abort(error)
      } else {
        fail(error)
      }
      await expect(start).rejects.toBe(error)
      await expect(call.end()).rejects.toBe(error)
      expect(client.close).toHaveBeenCalledWith()
      connected.resolve()
      await waitMicrotasks()
      expect(client.emit).not.toHaveBeenCalled()
    },
  )

  it('a call that is cancelled before start() never starts the function', async () => {
    const abortController = new AbortControllerFast()
    const reason = new Error('[test] cancel')
    abortController.abort(reason)
    const { call, client, connected } = createCall(abortController.signal)
    connected.resolve()
    await expect(call.start()).rejects.toBe(reason)
    await expect(call.end()).rejects.toBe(reason)
    expect(client.emit).not.toHaveBeenCalled()
  })

  it('a call that ends right after the connection has opened never starts the function', async () => {
    const abortController = new AbortControllerFast()
    const { call, client, connected } = createCall(abortController.signal)
    const start = call.start()
    const reason = new Error('[test] cancel')
    connected.resolve()
    void connected.promise.then(() => {
      abortController.abort(reason)
    })
    await expect(start).rejects.toBe(reason)
    expect(client.emit).not.toHaveBeenCalled()
  })

  it('a connection that cannot be opened ends the call with the error of connect()', async () => {
    const { call, client, connected } = createCall()
    const error = new Error('[test] connect')
    connected.reject(error)
    await expect(call.start()).rejects.toBe(error)
    await expect(call.end()).rejects.toBe(error)
    expect(client.close).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      'throws',
      (error: Error) => {
        throw error
      },
    ],
    ['rejects', (error: Error) => Promise.reject(error)],
  ])(
    'if the client %s at the input, the call ends with this error',
    async (_, send) => {
      const { call, client, connected } = createCall()
      const error = new Error('[test] send')
      client.emit.mockImplementation(() => send(error))
      connected.resolve()
      await expect(call.start()).rejects.toBe(error)
      await expect(call.end()).rejects.toBe(error)
      expect(client.close).toHaveBeenCalledTimes(1)
    },
  )
})
