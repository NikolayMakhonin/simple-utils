import type { IAbortSignalFast } from '@flemist/abort-controller-fast'

export type AbortSignalToPromiseOptions = {
  dontThrow?: null | boolean
}

/**
 * A promise that rejects with the reason of the abort when abortSignal aborts,
 * or resolves then with dontThrow. For a null signal, or one that never aborts,
 * it never settles, and its subscription stays on the signal until the abort
 */
export function abortSignalToPromise(
  abortSignal: IAbortSignalFast | null | undefined,
  options?: null | AbortSignalToPromiseOptions,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    abortSignal?.subscribe(error => {
      if (options?.dontThrow) {
        resolve()
      } else {
        reject(error)
      }
    })
  })
}
