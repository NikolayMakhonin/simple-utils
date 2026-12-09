import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { runWithFinally } from 'src/common/async/runWithFinally'
import type {
  NonThenable,
  PromiseOrValue,
  Thenable,
  ThenableOrValue,
} from 'src/common/types/common'

/**
 * Calls func with a new abort signal and aborts the signal once func ends, by a return, a throw, or the settling of
 * the promise that it returns, so that the work that func started with the signal stops
 */
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => Thenable<T>,
): Promise<T>
export function useAbortController<T extends NonThenable>(
  func: (abortSignal: IAbortSignalFast) => T,
): T
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => ThenableOrValue<T>,
): PromiseOrValue<T>
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => ThenableOrValue<T>,
): PromiseOrValue<T> {
  const abortController = new AbortControllerFast()
  return runWithFinally(
    null,
    () => func(abortController.signal),
    () => {
      abortController.abort()
    },
  )
}
