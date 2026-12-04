import type { IEmitter } from 'src/common/rx'
import type { PromiseOrValue } from 'src/common/types'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'

/**
 * Like emitter.emit(event), but gives onError the error of a listener,
 * thrown or rejected, in place of throwing it or returning its rejection
 */
export function emitHandlingErrors<T>(
  emitter: IEmitter<T>,
  event: T,
  onError: (error: unknown) => void,
): void {
  let promiseOrValue: PromiseOrValue<void>
  try {
    promiseOrValue = emitter.emit(event)
  } catch (error) {
    onError(error)
    return
  }
  if (isPromiseLike(promiseOrValue)) {
    promiseOrValue.then(null, onError)
  }
}
