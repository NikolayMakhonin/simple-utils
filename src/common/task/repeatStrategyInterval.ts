import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyAfter,
  TaskRepeatStrategyBefore,
  TaskStatusBase,
} from './types'

export type RepeatStrategyIntervalOptions = {
  /**
   * The time from the end of each execution to the start of the next one. It can have the same special values as the
   * delay of TaskRepeatStrategyBefore
   */
  interval: number
  /** Ends the repetition after a failed execution */
  stopIfFailed?: null | boolean
}

/** Repeats a task after each execution, also after a failed one, always with the same interval */
export function repeatStrategyInterval({
  interval,
  stopIfFailed,
}: RepeatStrategyIntervalOptions): TaskRepeatStrategy {
  function decideAfter(status: TaskStatusBase): TaskRepeatStrategyAfter {
    return stopIfFailed && status.lastFailedRuns
      ? { stop: true }
      : { delay: interval }
  }

  // Only decideAfter looks at the status, so the decision before each execution is the same object
  const decisionBefore: TaskRepeatStrategyBefore = { delay: decideAfter }
  return function intervalStrategy() {
    return decisionBefore
  }
}
