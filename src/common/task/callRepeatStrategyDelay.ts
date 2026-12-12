import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import type { TaskRepeatStrategyDelay, TaskStatusBase } from './types'

/**
 * Calls a delay function of a repeat strategy and returns its decision.
 * For a throw or a rejection of the function with the abort reason of abortSignal, it returns -1, the decision to execute again at once.
 * A delay function ends its wait early that way, as delay() and waitObservable() do.
 * A numeric delay that ends early also leads to the next execution at once
 */
export function callRepeatStrategyDelay<
  Result = any,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>(
  delay: TaskRepeatStrategyDelay<Result, Status>,
  status: Status,
  abortSignal: IAbortSignalFast,
): ReturnType<TaskRepeatStrategyDelay<Result, Status>> {
  function onError(error: unknown): number {
    if (!abortSignal.aborted || error !== abortSignal.reason) {
      throw error
    }
    return -1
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
