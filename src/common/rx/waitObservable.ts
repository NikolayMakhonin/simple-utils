import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import {
  promiseRejected,
  rejectAsResolve,
} from 'src/common/async/promise/rejectAsResolve'
import { EMPTY_FUNC } from 'src/common/constants'
import type { Unsubscribe } from 'src/common/types/common'
import type { IObservable } from './types'

/**
 * Waits for the first value of the observable for which predicate gives true, and gives this value. Without predicate,
 * it gives the next value. If the observable has a value already, this value comes at once and counts too. The argument
 * `first` of predicate is true for the first value that the wait gets.
 * If abortSignal aborts, the promise rejects with the reason of the abort. If predicate throws, it rejects with this
 * error
 */
export function waitObservable<T>(
  observable: IObservable<T>,
  predicate?: null | ((value: T, first: boolean) => boolean | null | undefined),
  abortSignal?: null | IAbortSignalFast,
): Promise<T> {
  if (abortSignal?.aborted) {
    return promiseRejected(abortSignal.reason)
  }
  return new Promise<T>(resolve => {
    let isFirst = true
    let isEnded = false
    // Both do nothing until the calls of subscribe below return, because the observable and the signal can call back
    // before that
    let unsubscribe: Unsubscribe = EMPTY_FUNC
    let unsubscribeAbort: Unsubscribe = EMPTY_FUNC

    // Comes after the call that settles the promise, so that the promise settles also if unsubscribe throws
    function end(): void {
      isEnded = true
      unsubscribeAbort()
      unsubscribe()
    }

    function onError(error: unknown): void {
      rejectAsResolve(resolve, error)
      end()
    }

    unsubscribe = observable.subscribe(value => {
      if (isEnded) {
        return
      }
      try {
        if (predicate && !predicate(value, isFirst)) {
          isFirst = false
          return
        }
      } catch (error) {
        // The error belongs to the caller of waitObservable, not to the code that emits the value
        onError(error)
        return
      }
      resolve(value)
      end()
    })
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- The method subscribe above can have called the listener already, which sets isEnded. TypeScript does not see this
    if (isEnded) {
      unsubscribe()
    } else if (abortSignal) {
      unsubscribeAbort = abortSignal.subscribe(onError)
    }
  })
}
