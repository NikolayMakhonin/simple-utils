import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import type { TimeoutArgs } from 'src/common/async/timeout/timeoutAbortController'
import { withTimeout } from 'src/common/async/timeout/withTimeout'
import { emitHandlingErrors } from 'src/common/rx/emitHandlingErrors'
import { waitObservable } from 'src/common/rx/waitObservable'
import { deserializeError } from '../serializeError'
import type {
  IWorkerEventBus,
  WorkerData,
  WorkerEvent,
  WorkerEventRequest,
} from '../types'

export type WorkerRequestOptions = TimeoutArgs

let requestIdLast = 0

/**
 * Sends a request to the other side of a running call, and gives what workerRequestHandler answers there: the response, or
 * the error of its handler, with which the promise rejects. It also rejects if the request cannot be sent, and when the
 * call ends.
 * The abortSignal and the timeout end only the wait for the answer. The other side does not learn of this, so its handler
 * goes on
 */
export function workerRequest<RequestData, ResponseData>(
  eventBus: IWorkerEventBus<WorkerEvent<unknown>, WorkerEvent<unknown>>,
  data: WorkerData<RequestData>,
  options?: null | WorkerRequestOptions,
): Promise<WorkerData<ResponseData>> {
  requestIdLast++
  const request: WorkerEventRequest<RequestData> = {
    type: 'request',
    requestId: requestIdLast,
    data,
  }
  return withTimeout(
    abortSignal => sendRequest(eventBus, request, abortSignal),
    {
      ...options,
      abortSignal: combineAbortSignals(
        eventBus.abortSignal,
        options?.abortSignal,
      ),
    },
  )
}

async function sendRequest<ResponseData>(
  eventBus: IWorkerEventBus<WorkerEvent<unknown>, WorkerEvent<unknown>>,
  request: WorkerEventRequest<unknown>,
  abortSignal: IAbortSignalFast | null,
): Promise<WorkerData<ResponseData>> {
  const abortControllerSend = new AbortControllerFast()
  // The wait begins before the send, because the answer can come during the send
  const answerPromise = waitObservable(
    eventBus,
    event =>
      (event.type === 'response' || event.type === 'responseError') &&
      event.requestId === request.requestId,
    combineAbortSignals(abortSignal, abortControllerSend.signal),
  )
  // The send can fail, for example for data that cannot be cloned. Then no answer comes, and the wait has to end
  emitHandlingErrors(eventBus, request, error => {
    abortControllerSend.abort(error)
  })
  const answer = await answerPromise
  // The send can also fail after the answer has come
  abortControllerSend.signal.throwIfAborted()
  if (answer.type === 'responseError') {
    throw deserializeError(answer.error)
  }
  return answer.data as WorkerData<ResponseData>
}
