import { describe, it, expect } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { Subject } from 'src/common/rx'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import type { IWorkerEventBus, WorkerEvent } from '../types'
import { serializeError } from '../helpers'
import { workerRequestHandler } from './workerRequestHandler'

describe('workerRequestHandler', () => {
  it('base', async () => {
    const requests = new Subject<WorkerEvent<any>>()
    const sent: WorkerEvent<any>[] = []
    const eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>> = {
      abortSignal: new AbortControllerFast().signal,
      subscribe: listener => requests.subscribe(listener),
      emit(event) {
        sent.push(event)
      },
    }
    const error = new Error('zero')
    workerRequestHandler<number, number>(eventBus, request => {
      if (request.data === 0) {
        throw error
      }
      return { data: request.data * 2 }
    })
    requests.emit({ type: 'request', requestId: 1, data: { data: 2 } })
    requests.emit({ type: 'request', requestId: 2, data: { data: 0 } })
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
  })

  it('a response that the bus cannot send gives the requester the error of the send', async () => {
    const requests = new Subject<WorkerEvent<any>>()
    const sent: WorkerEvent<any>[] = []
    const errorSend = new Error('send')
    const eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>> = {
      abortSignal: new AbortControllerFast().signal,
      subscribe: listener => requests.subscribe(listener),
      emit(event) {
        if (event.type === 'response') {
          throw errorSend
        }
        sent.push(event)
      },
    }
    workerRequestHandler<number, number>(eventBus, o => o)
    requests.emit({ type: 'request', requestId: 1, data: { data: 2 } })
    await waitMicrotasks()
    expect(sent).toEqual([
      { type: 'responseError', requestId: 1, error: serializeError(errorSend) },
    ])
  })
})
