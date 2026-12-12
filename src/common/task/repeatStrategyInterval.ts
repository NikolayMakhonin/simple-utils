import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyAfter,
  TaskRepeatStrategyBefore,
  TaskStatusBase,
} from './types'

export type RepeatStrategyIntervalOptions = {
  interval: number
  /** true - ends the repetition after a failed execution */
  stopIfFailed?: null | boolean
}

/** Repeats the task after every execution, a successful and a failed one, with a fixed interval */
export function repeatStrategyInterval({
  interval,
  stopIfFailed,
}: RepeatStrategyIntervalOptions): TaskRepeatStrategy {
  // The interval decides exclusively after an execution, so every call before an execution gets the same decision
  const strategyResult: TaskRepeatStrategyBefore = { delay: intervalDelay }
  return function intervalStrategy() {
    return strategyResult
  }

  function intervalDelay(
    status: TaskStatusBase,
  ): number | TaskRepeatStrategyAfter {
    if (stopIfFailed && status.lastFailedRuns) {
      return { stop: true }
    }
    return interval
  }
}
