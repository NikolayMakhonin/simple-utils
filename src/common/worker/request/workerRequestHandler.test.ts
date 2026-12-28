import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { Subject } from 'src/common/rx'
import { serializeError } from '../serializeError'
import type { WorkerData, WorkerEvent } from '../types'
import { workerRequestHandler } from './workerRequestHandler'

type TestEvent = WorkerEvent<number>

describe('workerRequestHandler', () => {
  /** Lets handler answer the requests of a bus, whose method emit is `send` */
  function createRequests(
    handler: (
      data: WorkerData<number>,
      abortSignal: IAbortSignalFast,
    ) => WorkerData<number>,
    send: (event: TestEvent) => void,
  ) {
    const abortController = new AbortControllerFast()
    const requests = new Subject<TestEvent>()
    const unsubscribe = workerRequestHandler<number, number>(
      {
        abortSignal: abortController.signal,
        subscribe: listener => requests.subscribe(listener),
        emit: send,
      },
      handler,
    )
    return { requests, abortController, unsubscribe }
  }

  it('answers each request with the result or with the error of handler', async () => {
    const sent: TestEvent[] = []
    const error = new Error('zero')
    const { requests, unsubscribe } = createRequests(
      ({ data }) => {
        if (data === 0) {
          throw error
        }
        return { data: data * 2 }
      },
      event => {
        sent.push(event)
      },
    )
    void requests.emit({ type: 'request', requestId: 1, data: { data: 2 } })
    void requests.emit({ type: 'request', requestId: 2, data: { data: 0 } })
    void requests.emit({ type: 'event', data: { data: 3 } })
    await waitMicrotasks()
    expect(sent).toHaveLength(2)
    expect(sent).toContainEqual({
      type: 'response',
      requestId: 1,
      data: { data: 4 },
    })
    expect(sent).toContainEqual({
      type: 'responseError',
      requestId: 2,
      error: serializeError(error),
    })

    unsubscribe()
    expect(requests.hasListeners).toBe(false)
  })

  it('answers with the error of the send if the result cannot be sent', async () => {
    const sent: TestEvent[] = []
    const errorSend = new Error('send')
    const { requests } = createRequests(
      o => o,
      event => {
        if (event.type === 'response') {
          throw errorSend
        }
        sent.push(event)
      },
    )
    await requests.emit({ type: 'request', requestId: 1, data: { data: 2 } })
    expect(sent).toEqual([
      { type: 'responseError', requestId: 1, error: serializeError(errorSend) },
    ])
  })

  it('gives the emitter of the request an error that cannot be sent', async () => {
    const errorSend = new Error('send')
    const { requests } = createRequests(
      o => o,
      () => {
        throw errorSend
      },
    )
    await expect(
      requests.emit({ type: 'request', requestId: 1, data: { data: 2 } }),
    ).rejects.toBe(errorSend)
  })

  it('sends nothing after the end of the call, about which handler learns by its signal', async () => {
    const send = vi.fn()
    const onAbort = vi.fn()
    const { requests, abortController } = createRequests(
      ({ data }, abortSignal) => {
        abortSignal.subscribe(onAbort)
        abortController.abort('the end')
        if (data === 0) {
          throw new Error('zero')
        }
        return { data }
      },
      send,
    )
    await requests.emit({ type: 'request', requestId: 1, data: { data: 1 } })
    expect(onAbort.mock.calls).toEqual([['the end']])
    await requests.emit({ type: 'request', requestId: 2, data: { data: 0 } })
    expect(send).not.toHaveBeenCalled()
  })
})
