import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import type { TaskRepeatStrategyDelay, TaskStatusBase } from './types'

/**
 * Calls a delay function of a repeat strategy and returns its decision,
 * or the decision to execute again at once (-1) in place of the abort reason of abortSignal that the function throws or rejects with,
 * because a delay function ends its wait early that way, as delay() and waitObservable() do,
 * and a wait that ends early leads to the next execution at once, as a numeric delay that ends early does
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
