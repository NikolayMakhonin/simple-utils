import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { PromiseLikeOrValue, Unsubscribe } from 'src/common/types/common'
import { logErrorAfterEnd } from '../logErrorAfterEnd'
import { serializeError } from '../serializeError'
import type {
  IWorkerEventBus,
  WorkerData,
  WorkerEvent,
  WorkerEventRequest,
} from '../types'

/**
 * Answers every request that workerRequest sends from the other side of a running call, with the result or with the error
 * of handler. So a call needs only one handler on each side.
 * The abortSignal of handler aborts when the call ends, but not when a requester no longer waits for its answer. An error
 * of handler that comes after the end goes to the console, unless it is only the reaction to this abort
 */
export function workerRequestHandler<RequestData, ResponseData>(
  eventBus: IWorkerEventBus<WorkerEvent<unknown>, WorkerEvent<unknown>>,
  handler: (
    data: WorkerData<RequestData>,
    abortSignal: IAbortSignalFast,
  ) => PromiseLikeOrValue<WorkerData<ResponseData>>,
): Unsubscribe {
  const { abortSignal } = eventBus

  async function answer({
    requestId,
    data,
  }: WorkerEventRequest<RequestData>): Promise<void> {
    try {
      const result = await handler(data, abortSignal)
      await eventBus.emit({ type: 'response', requestId, data: result })
    } catch (error) {
      logErrorAfterEnd('workerRequestHandler', error, abortSignal)
      // The result can also be one that cannot be sent, such as a function. Without an answer, the requester would wait
      // until the call ends
      await eventBus.emit({
        type: 'responseError',
        requestId,
        error: serializeError(error),
      })
    }
  }

  return eventBus.subscribe(event =>
    event.type === 'request'
      ? answer(event as WorkerEventRequest<RequestData>)
      : undefined,
  )
}
