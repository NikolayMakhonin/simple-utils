import { AbortError } from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug'
import type { TaskOptionsBase } from './TaskBase'

/**
 * Writes an error to the console, if the options of the task want it. The level of the error comes from logFuncError. If
 * this function gives null or is missing, an AbortError has the level debug, and any other error the level error.
 * Nothing is written if logFuncError gives false, or if the limit logLevel leaves this level out, as `LogLevel.warn`
 * does with debug. Without logLevel, no level is left out
 */
export function logTaskError(
  message: string,
  error: unknown,
  options?: null | Pick<TaskOptionsBase, 'logLevel' | 'logFuncError'>,
): void {
  const level = options?.logFuncError?.(error) ?? getLevelDefault(error)
  if (level === false || level > (options?.logLevel ?? LogLevel.debug)) {
    return
  }
  if (level === LogLevel.error) {
    console.error(message, error)
  } else if (level === LogLevel.warn) {
    console.warn(message, error)
  } else {
    console.log(message, error)
  }
}

function getLevelDefault(error: unknown) {
  return error instanceof AbortError ? LogLevel.debug : LogLevel.error
}
