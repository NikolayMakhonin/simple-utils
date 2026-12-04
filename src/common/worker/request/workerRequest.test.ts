import { describe, it, expect } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { Subject } from 'src/common/rx'
import type { IWorkerEventBus, WorkerEvent } from '../types'
import { serializeError } from '../helpers'
import { workerRequest } from './workerRequest'

describe('workerRequest', () => {
  it('base', async () => {
    const events = new Subject<WorkerEvent<any>>()
    const eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>> = {
      abortSignal: new AbortControllerFast().signal,
      subscribe: listener => events.subscribe(listener),
      // Responds during the send: the double of the number, or an error for 0
      emit(event) {
        if (event.type !== 'request') {
          return
        }
        const value: number = event.data.data
        events.emit(
          value === 0
            ? {
                type: 'responseError',
                requestId: event.requestId,
                error: serializeError(new Error('zero')),
              }
            : {
                type: 'response',
                requestId: event.requestId,
                data: { data: value * 2 },
              },
        )
      },
    }
    expect(await workerRequest(eventBus, { data: 2 })).toEqual({ data: 4 })
    await expect(workerRequest(eventBus, { data: 0 })).rejects.toThrow('zero')
    expect(events.hasListeners).toBe(false)
  })

  it('a request that the bus cannot send rejects with the error of the send and leaves no subscription', async () => {
    const abortController = new AbortControllerFast()
    const events = new Subject<WorkerEvent<any>>()
    const error = new Error('send')
    const eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>> = {
      abortSignal: abortController.signal,
      subscribe: listener => events.subscribe(listener),
      emit() {
        throw error
      },
    }
    await expect(workerRequest(eventBus, { data: 1 })).rejects.toBe(error)
    expect(events.hasListeners).toBe(false)
    // The end of the call must not reject a wait that nothing handles
    abortController.abort()
  })

  it('a send that throws after a response came during it rejects with the error of the send', async () => {
    const events = new Subject<WorkerEvent<any>>()
    const error = new Error('send')
    const eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>> = {
      abortSignal: new AbortControllerFast().signal,
      subscribe: listener => events.subscribe(listener),
      emit(event) {
        if (event.type === 'request') {
          events.emit({
            type: 'response',
            requestId: event.requestId,
            data: { data: 2 },
          })
        }
        throw error
      },
    }
    await expect(workerRequest(eventBus, { data: 1 })).rejects.toBe(error)
    expect(events.hasListeners).toBe(false)
  })
})
