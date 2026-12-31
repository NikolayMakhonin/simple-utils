/**
 * Tells whether the error is an AbortError, either that of @flemist/abort-controller-fast or that of the platform. An
 * aborted fetch, for example, throws the second one
 */
export function isAbortError(error: unknown): boolean {
  // Both have this name, but they are of different classes
  return error instanceof Error && error.name === 'AbortError'
}
