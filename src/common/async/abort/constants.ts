import { AbortError } from '@flemist/abort-controller-fast'

/**
 * A handler for catch that returns for an AbortError of @flemist/abort-controller-fast and rethrows every other
 * error
 */
// eslint-disable-next-line func-style -- a constant that callers pass to catch, named by its const in stack traces
export const SUPPRESS_ABORT_ERROR = (error: unknown) => {
  if (error instanceof AbortError) {
    return
  }
  throw error
}
