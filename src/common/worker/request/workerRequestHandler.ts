import {
  type IWorkerEventBus,
  type WorkerData,
  type WorkerEvent,
  type WorkerEventRequest,
  type WorkerEventResponse,
  type WorkerEventResponseError,
} from '../types'
import { serializeError } from '../helpers'
import type { Unsubscribe, PromiseLikeOrValue } from 'src/common/types'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'

/**
 * Answers the requests of workerRequest on the event bus of a worker call
 * with the result of handler, or with the error of handler.
 * The abortSignal that handler gets aborts when the call ends,
 * never when a requester stops waiting for its response
 */
export function workerRequestHandler<RequestData, ResponseData>(
  eventBus: IWorkerEventBus<WorkerEvent<any>, WorkerEvent<any>>,
  handler: (
    data: WorkerData<RequestData>,
    abortSignal: IAbortSignalFast,
  ) => PromiseLikeOrValue<WorkerData<ResponseData>>,
): Unsubscribe {
  async function respond(
    request: WorkerEventRequest<RequestData>,
  ): Promise<void> {
    let response: WorkerEventResponse<ResponseData> | WorkerEventResponseError
    try {
      const result = await handler(request.data, eventBus.abortSignal)
      response = {
        type: 'response',
        requestId: request.requestId,
        data: result,
      }
    } catch (error) {
      response = {
        type: 'responseError',
        requestId: request.requestId,
        error: serializeError(error),
      }
    }
    if (eventBus.abortSignal.aborted) {
      return
    }
    try {
      eventBus.emit(response)
    } catch (error) {
      // A response that cannot be sent, such as one with data that cannot be cloned,
      // is replaced by the error of the send.
      // The requester gets that error instead of waiting for a response that never comes
      eventBus.emit({
        type: 'responseError',
        requestId: request.requestId,
        error: serializeError(error),
      })
    }
  }

  return eventBus.subscribe(event => {
    if (event.type !== 'request') {
      return
    }
    void respond(event)
  })
}
