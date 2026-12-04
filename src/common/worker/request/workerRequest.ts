import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { waitObservable } from 'src/common/rx'
import type { IWorkerEventBus, WorkerData, WorkerEvent } from '../types'
import { deserializeError } from '../helpers'
import { withTimeout } from 'src/common/async/timeout/withTimeout'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import type { IClock } from 'src/common/time/clock'

let prevRequestId = 0

export type WorkerRequestOptions = {
  readonly abortSignal?: null | IAbortSignalFast
  readonly timeout?: null | number
  readonly clock?: null | IClock
}

/**
 * Sends a request through the event bus of a worker call
 * and resolves with the response of workerRequestHandler on the other side,
 * or rejects with the error of its handler.
 * The abortSignal and the timeout of the options end only the wait for the response.
 * The handler on the other side runs on,
 * because no event of the bus tells it that the wait has ended
 */
export function workerRequest<RequestData, ResponseData>(
  eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>>,
  data: WorkerData<RequestData>,
  options?: null | WorkerRequestOptions,
): Promise<WorkerData<ResponseData>> {
  const requestId = ++prevRequestId

  return withTimeout(
    abortSignal => {
      // Ends the wait with the error of a send that throws, such as for data
      // that cannot be cloned, so that the request rejects with that error
      // and leaves no subscription on the bus.
      // The wait subscribes before the send, because a response can come during the send
      const abortControllerSend = new AbortControllerFast()
      const promise = waitObservable(
        eventBus,
        event =>
          (event.type === 'response' || event.type === 'responseError') &&
          event.requestId === requestId,
        combineAbortSignals(abortSignal, abortControllerSend.signal),
      ).then(event => {
        if (event.type === 'responseError') {
          throw deserializeError(event.error)
        }
        return event.data
      })

      try {
        eventBus.emit({ type: 'request', requestId, data })
      } catch (error) {
        abortControllerSend.abort(error)
        // The request rejects with the error of the send
        // also when a response came during the send and resolved the wait
        return promise.then(() => {
          throw error
        })
      }

      return promise
    },
    {
      abortSignal: combineAbortSignals(
        eventBus.abortSignal,
        options?.abortSignal,
      ),
      timeout: options?.timeout,
      clock: options?.clock,
    },
  )
}
