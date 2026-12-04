import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'

/**
 * An abort signal that aborts when the promise settles:
 * with the default AbortError of AbortControllerFast when it resolves,
 * and with its error when it rejects
 */
export function promiseToAbortSignal(
  promise: PromiseLike<any>,
): IAbortSignalFast {
  const abortController = new AbortControllerFast()
  promise.then(
    () => {
      abortController.abort()
    },
    error => {
      abortController.abort(error)
    },
  )
  return abortController.signal
}
