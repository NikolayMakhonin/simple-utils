import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'

/**
 * An abort signal that aborts when the promise settles: with the reason of the rejection, or with an AbortError when
 * the promise resolves or rejects with undefined
 */
export function promiseToAbortSignal(
  promise: PromiseLike<unknown>,
): IAbortSignalFast {
  const abortController = new AbortControllerFast()
  promise.then(
    () => abortController.abort(),
    (reason: unknown) => abortController.abort(reason),
  )
  return abortController.signal
}
