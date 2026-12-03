import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import type { TaskRepeatStrategyDelay, TaskStatusBase } from './types'

/**
 * Calls a delay function of a repeat strategy and returns its decision,
 * or no decision in place of the abort reason of abortSignal that the function throws or rejects with,
 * because a delay function ends its wait early that way, as delay() and waitObservable() do
 */
export function callRepeatStrategyDelay<
  Result = any,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>(
  delay: TaskRepeatStrategyDelay<Result, Status>,
  status: Status,
  abortSignal: IAbortSignalFast,
): ReturnType<TaskRepeatStrategyDelay<Result, Status>> {
  function onError(error: unknown): null {
    if (!abortSignal.aborted || error !== abortSignal.reason) {
      throw error
    }
    return null
  }

  try {
    const resultOrPromise = delay(status, abortSignal)
    return isPromiseLike(resultOrPromise)
      ? resultOrPromise.then(null, onError)
      : resultOrPromise
  } catch (error) {
    return onError(error)
  }
}
