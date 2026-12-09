import type {
  IAbortSignalFast,
  IUnsubscribe,
} from '@flemist/abort-controller-fast'
import { EMPTY_FUNC } from 'src/common/constants'
import { rejectAsResolve } from 'src/common/async/promise/rejectAsResolve'

/**
 * Like the promise, but rejects with the reason of the abort as soon as abortSignal aborts,
 * while the work behind the promise goes on, and a rejection of the promise after the abort
 * raises no unhandled rejection. Without a signal it gives the promise itself
 */
export function promiseToAbortable<T>(
  abortSignal: IAbortSignalFast | null | undefined,
  promise: Promise<T>,
): Promise<T> {
  if (!abortSignal) {
    return promise
  }

  return new Promise<T>(function executor(resolve) {
    // Does nothing until subscribe returns, because subscribe calls onReject before it returns when the signal is
    // aborted already
    let unsubscribe: IUnsubscribe = EMPTY_FUNC
    function onResolve(value: T) {
      unsubscribe()
      resolve(value)
    }

    function onReject(reason: unknown) {
      unsubscribe()
      rejectAsResolve(resolve, reason)
    }

    // Before then, because the then of a subclass of Promise can call back before it returns, and the callback must
    // find the subscription to remove it
    unsubscribe = abortSignal.subscribe(onReject)
    // Also for a signal aborted already, so that a later rejection of the promise is handled whenever the abort comes
    promise.then(onResolve, onReject)
  })
}
