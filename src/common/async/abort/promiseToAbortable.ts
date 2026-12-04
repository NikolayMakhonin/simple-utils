import type {
  IAbortSignalFast,
  IUnsubscribe,
} from '@flemist/abort-controller-fast'
import { rejectAsResolve } from 'src/common/async/promise/rejectAsResolve'

/**
 * Like the promise, but rejects with the reason of the abort as soon as abortSignal aborts,
 * while the work behind the promise goes on. Without a signal it gives the promise itself
 */
export function promiseToAbortable<T>(
  abortSignal: IAbortSignalFast | null | undefined,
  promise: Promise<T>,
): Promise<T> {
  if (!abortSignal) {
    return promise
  }

  return new Promise<T>(function executor(resolve) {
    if (abortSignal.aborted) {
      rejectAsResolve(resolve, abortSignal.reason)
      return
    }

    let unsubscribe: IUnsubscribe | null = null
    function onResolve(value: T) {
      if (unsubscribe) {
        unsubscribe()
      }
      resolve(value)
    }

    function onReject(reason: any) {
      if (unsubscribe) {
        unsubscribe()
      }

      rejectAsResolve(resolve, reason)
    }

    promise.then(onResolve, onReject)

    unsubscribe = abortSignal.subscribe(onReject)
  })
}
