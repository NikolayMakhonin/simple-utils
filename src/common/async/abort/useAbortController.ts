import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { runWithFinally } from 'src/common/async/runWithFinally'
import type { PromiseLikeOrValue, PromiseOrValue } from 'src/common/types'

/**
 * Calls func with a new abort signal and aborts it when func ends, with its result or its error,
 * so that the work that func started with the signal stops
 */
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => PromiseLike<T>,
): Promise<T>
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => PromiseLikeOrValue<T>,
): PromiseOrValue<T>
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => T,
): T
export function useAbortController<T>(
  func: (abortSignal: IAbortSignalFast) => PromiseLikeOrValue<T>,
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
