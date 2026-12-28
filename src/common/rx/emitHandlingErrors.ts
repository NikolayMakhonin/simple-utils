import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import type { IEmitter } from './types'

/**
 * Like emitter.emit(event), but it does not throw an error of a listener. It calls onError with this error instead, also
 * if the listener has returned a promise that rejects
 */
export function emitHandlingErrors<T>(
  emitter: IEmitter<T>,
  event: T,
  onError: (error: unknown) => void,
): void {
  try {
    const promiseOrValue = emitter.emit(event)
    if (isPromiseLike(promiseOrValue)) {
      promiseOrValue.catch(onError)
    }
  } catch (error) {
    onError(error)
  }
}
