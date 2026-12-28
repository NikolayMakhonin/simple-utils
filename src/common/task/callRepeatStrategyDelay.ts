import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { promiseLikeToPromise } from 'src/common/async/promise/promiseLikeToPromise'
import type { PromiseOrValue } from 'src/common/types/common'
import type { TaskRepeatStrategyDelay, TaskStatusBase } from './types'

/**
 * Calls a delay function of a strategy, and gives its decision. The function can end its wait early by throwing the reason
 * of abortSignal, as delay() and waitObservable() do. Then the decision is -1, so the next execution starts at once
 */
// eslint-disable-next-line sonarjs/function-return-type -- It returns without a promise if the delay function returns none, by design
export function callRepeatStrategyDelay<Status extends TaskStatusBase>(
  delay: TaskRepeatStrategyDelay<unknown, Status>,
  status: Status,
  abortSignal: IAbortSignalFast,
): PromiseOrValue<Awaited<ReturnType<TaskRepeatStrategyDelay>>> {
  function onError(error: unknown): number {
    if (!abortSignal.aborted || error !== abortSignal.reason) {
      throw error
    }
    return -1
  }

  try {
    const decision = promiseLikeToPromise(delay(status, abortSignal))
    return decision instanceof Promise ? decision.catch(onError) : decision
  } catch (error) {
    return onError(error)
  }
}
