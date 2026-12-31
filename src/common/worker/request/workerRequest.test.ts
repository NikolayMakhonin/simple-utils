import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { TimeoutError } from 'src/common/async/timeout/TimeoutError'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { Subject } from 'src/common/rx'
import { ClockMock } from 'src/common/time/clock'
import type { PromiseOrValue } from 'src/common/types/common'
import { serializeError } from '../serializeError'
import type { IWorkerEventBus, WorkerEvent, WorkerEventRequest } from '../types'
import { workerRequest } from './workerRequest'

type TestEvent = WorkerEvent<number>

describe('workerRequest', () => {
  /** Creates the bus of a call. Its other side can answer a request at once, through `answer` */
  function createEventBus(
    onRequest: (
      request: WorkerEventRequest<number>,
      answer: (event: TestEvent) => void,
    ) => PromiseOrValue<void>,
  ) {
    const abortController = new AbortControllerFast()
    const events = new Subject<TestEvent>()
    const eventBus: IWorkerEventBus<TestEvent, TestEvent> = {
      abortSignal: abortController.signal,
      subscribe: listener => events.subscribe(listener),
      emit(event) {
        expect(event.type).toBe('request')
        return onRequest(event as WorkerEventRequest<number>, answer => {
          void events.emit(answer)
        })
      },
    }
    return { eventBus, events, abortController }
  }

  it('gives the response, or throws the error of the other side', async () => {
    const { eventBus, events } = createEventBus(
      ({ requestId, data }, answer) => {
        answer(
          data.data === 0
            ? {
                type: 'responseError',
                requestId,
                error: serializeError(new Error('zero')),
              }
            : { type: 'response', requestId, data: { data: data.data * 2 } },
        )
      },
    )
    expect(await workerRequest(eventBus, { data: 2 })).toEqual({ data: 4 })
    await expect(workerRequest(eventBus, { data: 0 })).rejects.toThrow('zero')
    expect(events.hasListeners).toBe(false)
  })

  it('waits for the answer with its own requestId', async () => {
    const { eventBus } = createEventBus((request, answer) => {
      const { requestId } = request
      answer({ type: 'event', data: { data: 1 } })
      answer({ ...request, data: { data: 2 } })
      answer({ type: 'response', requestId: requestId - 1, data: { data: 3 } })
      answer({ type: 'response', requestId, data: { data: 4 } })
    })
    expect(await workerRequest(eventBus, { data: 0 })).toEqual({ data: 4 })
  })

  it('the abortSignal, the end of the call, and the timeout end the wait', async () => {
    const { eventBus, events, abortController } = createEventBus(() => {})
    const abortControllerRequest = new AbortControllerFast()
    const promiseAborted = workerRequest(
      eventBus,
      { data: 1 },
      { abortSignal: abortControllerRequest.signal },
    )
    const reason = new Error('aborted')
    abortControllerRequest.abort(reason)
    await expect(promiseAborted).rejects.toBe(reason)

    const clock = new ClockMock()
    const promiseTimeout = workerRequest(
      eventBus,
      { data: 1 },
      { timeout: 10, clock },
    )
    await expect(
      waitClockTimeMock(clock.time, promiseTimeout),
    ).rejects.toBeInstanceOf(TimeoutError)
    expect(events.hasListeners).toBe(false)

    const promiseEnded = workerRequest(eventBus, { data: 1 })
    const reasonEnd = new Error('the call has ended')
    abortController.abort(reasonEnd)
    await expect(promiseEnded).rejects.toBe(reasonEnd)
    expect(events.hasListeners).toBe(false)
  })

  it('after the end of the call, rejects with its reason and sends nothing', async () => {
    const onRequest = vi.fn()
    const { eventBus, events, abortController } = createEventBus(onRequest)
    const reason = new Error('the call has ended')
    abortController.abort(reason)
    await expect(workerRequest(eventBus, { data: 1 })).rejects.toBe(reason)
    expect(onRequest).not.toHaveBeenCalled()
    expect(events.hasListeners).toBe(false)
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
    'if the send %s, rejects with its error and leaves no subscription',
    async (_, fail) => {
      const error = new Error('send')
      const { eventBus, events, abortController } = createEventBus(() =>
        fail(error),
      )
      await expect(workerRequest(eventBus, { data: 1 })).rejects.toBe(error)
      expect(events.hasListeners).toBe(false)
      // The end of the call must not reject a wait that nothing handles
      abortController.abort()
    },
  )

  it('rejects with the error of the send also if the answer came during it', async () => {
    const error = new Error('send')
    const { eventBus, events } = createEventBus(({ requestId }, answer) => {
      answer({ type: 'response', requestId, data: { data: 2 } })
      throw error
    })
    await expect(workerRequest(eventBus, { data: 1 })).rejects.toBe(error)
    expect(events.hasListeners).toBe(false)
  })
})
