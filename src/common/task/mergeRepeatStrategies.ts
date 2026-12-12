import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyDelay,
  TaskStatusBase,
} from './types'
import { callRepeatStrategyDelay } from './callRepeatStrategyDelay'

/**
 * Merges repeat strategies into one that takes each decision from the first strategy that makes it, as a ?? b takes a value.
 * Before an execution, the first strategy that stops or skips it decides.
 * No strategy after a stop is asked.
 * After the execution, the first delay that gives a number, a stop, or a delay decides.
 * A delay function runs exclusively after the earlier delays give no decision, so its wait follows theirs
 */
export function mergeRepeatStrategies<
  Result = any,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>(
  ...strategies: (TaskRepeatStrategy<Result, Status> | null | undefined)[]
): TaskRepeatStrategy<Result, Status> {
  return function merged(status) {
    let skipRun = false
    const delays: (number | TaskRepeatStrategyDelay<Result, Status>)[] = []

    for (let i = 0, len = strategies.length; i < len; i++) {
      const strategy = strategies[i]
      if (strategy == null) {
        continue
      }
      const strategyResult = strategy(status)
      if (strategyResult == null) {
        continue
      }

      // The first strategy that stops or skips the execution decides it
      if (!skipRun) {
        if (strategyResult.stop) {
          return { stop: true, stopReason: strategyResult.stopReason }
        }
        if (strategyResult.skipRun) {
          skipRun = true
        }
      }
      if (strategyResult.delay != null) {
        delays.push(strategyResult.delay)
      }
    }

    return {
      skipRun,
      delay: mergeDelays<Result, Status>(delays),
    }
  }
}

function mergeDelays<
  Result = any,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>(
  delays: (number | TaskRepeatStrategyDelay<Result, Status>)[],
): null | number | TaskRepeatStrategyDelay<Result, Status> {
  if (delays.length === 0) {
    return null
  }
  if (delays.length === 1) {
    return delays[0]
  }

  return async function mergedDelay(status, delayAbortSignal) {
    // The first delay that decides applies: a number, a stop, or a delay
    for (let i = 0, len = delays.length; i < len; i++) {
      const _delay = delays[i]
      if (typeof _delay === 'number') {
        return _delay
      }
      const result = await callRepeatStrategyDelay(
        _delay,
        status,
        delayAbortSignal,
      )
      if (
        typeof result === 'number' ||
        (result != null && (result.stop || result.delay != null))
      ) {
        return result
      }
    }
    return null
  }
}
