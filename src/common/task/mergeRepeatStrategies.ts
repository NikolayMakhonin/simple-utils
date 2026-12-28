import { callRepeatStrategyDelay } from './callRepeatStrategyDelay'
import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyDelay,
  TaskStatusBase,
} from './types'

/**
 * Merges strategies into one, which takes each decision from the first strategy that makes it.
 * Before an execution, this is the first one with a stop or with skipRun. The strategies after a stop are not called.
 * After an execution, this is the first one whose delay is a number, or a function that gives a number, a stop, or a
 * delay. The functions after it are not called
 */
export function mergeRepeatStrategies<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>(
  ...strategies: (null | undefined | TaskRepeatStrategy<Result, Status>)[]
): TaskRepeatStrategy<Result, Status> {
  return function mergedStrategy(status) {
    let isSkipped = false
    const delays: (number | TaskRepeatStrategyDelay<Result, Status>)[] = []
    for (let i = 0, len = strategies.length; i < len; i++) {
      const decision = strategies[i]?.(status)
      if (decision == null) {
        continue
      }
      if (decision.stop && !isSkipped) {
        return { stop: true, stopReason: decision.stopReason }
      }
      if (decision.skipRun) {
        isSkipped = true
      }
      if (decision.delay != null) {
        delays.push(decision.delay)
      }
    }
    return {
      skipRun: isSkipped,
      delay: delays.length > 1 ? mergeDelays(delays) : delays[0],
    }
  }
}

function mergeDelays<Status extends TaskStatusBase>(
  delays: (number | TaskRepeatStrategyDelay<unknown, Status>)[],
): TaskRepeatStrategyDelay<unknown, Status> {
  return async function mergedDelay(status, delayAbortSignal) {
    for (let i = 0, len = delays.length; i < len; i++) {
      const delay = delays[i]
      const decision =
        typeof delay === 'number'
          ? delay
          : // eslint-disable-next-line no-await-in-loop -- The next function is only called if this one decides nothing
            await callRepeatStrategyDelay(delay, status, delayAbortSignal)
      if (
        typeof decision === 'number' ||
        (decision != null && (decision.stop || decision.delay != null))
      ) {
        return decision
      }
    }
    return null
  }
}
