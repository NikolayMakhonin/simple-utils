import type { IObservable } from './types'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { Unsubscribe } from 'src/common/types/common'
import { rejectAsResolve } from 'src/common/async/promise/rejectAsResolve'

export function waitObservable<T>(
  observable: IObservable<T>,
  predicate?: null | ((value: T, first: boolean) => boolean | null | undefined),
  abortSignal?: null | IAbortSignalFast,
): Promise<T> {
  return new Promise<T>(resolve => {
    let resolved = false

    let unsubscribeAbort: Unsubscribe | null | undefined = null
    let unsubscribeObservable: Unsubscribe | null = null
    function _resolve(value: T) {
      unsubscribeAbort?.()
      unsubscribeObservable?.()
      resolved = true
      resolve(value)
    }
    function _reject(error: any) {
      unsubscribeAbort?.()
      unsubscribeObservable?.()
      resolved = true
      rejectAsResolve(resolve, error)
    }

    if (abortSignal?.aborted) {
      _reject(abortSignal.reason)
      return
    }
    unsubscribeAbort = abortSignal?.subscribe(_reject)

    let first = true
    unsubscribeObservable = observable.subscribe(value => {
      if (resolved) {
        return
      }
      let isMatched: boolean | null | undefined
      // An error of predicate belongs to the waiter, not to the code that emits
      try {
        isMatched = !predicate || predicate(value, first)
      } catch (error) {
        _reject(error)
        return
      }
      if (isMatched) {
        _resolve(value)
      }
      first = false
    })
    if (resolved) {
      unsubscribeObservable?.()
    }
  })
}
