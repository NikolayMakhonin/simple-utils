import { AbortError } from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug'
import type { TaskOptionsBase } from './TaskBase'

/**
 * Logs an error of a task by the options logFuncError and logLevel of the task.
 * logFuncError gives the level of the error, or false to skip it, or null for the default level,
 * which is debug for an AbortError and error for any other error.
 * The error is logged when its level is at most logLevel, or at any level when logLevel is not set
 */
export function logTaskError(
  message: string,
  error: unknown,
  options?: null | Pick<TaskOptionsBase, 'logLevel' | 'logFuncError'>,
): void {
  let level = options?.logFuncError?.(error)
  if (level === false) {
    return
  }
  if (level == null) {
    level = error instanceof AbortError ? LogLevel.debug : LogLevel.error
  }
  if (options?.logLevel == null || options.logLevel >= level) {
    if (level <= LogLevel.error) {
      console.error(message, error)
    } else if (level <= LogLevel.warn) {
      console.warn(message, error)
    } else {
      console.log(message, error)
    }
  }
}
