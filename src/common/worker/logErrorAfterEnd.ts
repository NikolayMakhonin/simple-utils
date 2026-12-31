import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { isAbortError } from 'src/common/async/abort/isAbortError'

/**
 * Writes an error of a call to the console if the call has ended already, because nobody can get the error then. The
 * signal aborts at the end of the call. Before that, the function does nothing.
 * It leaves out an error by which code only reacts to the end: the reason of the signal, and an AbortError
 * @param name The tool that has the error. The text in the console begins with this name
 */
export function logErrorAfterEnd(
  name: string,
  error: unknown,
  { aborted, reason }: IAbortSignalFast,
): void {
  if (aborted && error !== reason && !isAbortError(error)) {
    console.error(`[${name}] error after the end of the call`, error)
  }
}
