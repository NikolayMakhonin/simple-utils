import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyBefore,
  TaskStatusBase,
} from './types'

const MULT_DEFAULT = 2

/** Delays in milliseconds, each of them `mult` times as long as the one before it */
export type RetryDelaysExponential = {
  /** The delay before the first retry */
  min: number
  /** The longest delay. The delays grow up to it and then stay the same */
  max: number
  /** The default is 2 */
  mult?: null | number
}

export type RepeatStrategyRetryOptions = {
  /** How many retries can follow each other without a success, an integer, 0 or greater. The default is no limit */
  maxRetries?: null | number
  /**
   * No retry starts later than this time after the start of the first failed execution, in milliseconds, 0 or greater. A
   * success ends this time, and the next failure starts it anew. The default is no limit
   */
  maxTotalTime?: null | number
  /**
   * The time from the end of a failed execution to its retry, in milliseconds. In a list, the first delay is for the
   * first retry, and so on. The last delay is also for all retries after it. The delays can have the same special values
   * as the delay of TaskRepeatStrategyBefore. Without delays, or with an empty list, each delay is 0
   */
  delays: null | undefined | number[] | RetryDelaysExponential
  /**
   * Makes each delay random, so that many clients do not retry at the same moment. The delay then lies between
   * `delay / jitter` and `delay * jitter`. It is a finite number, 1 or greater. The default is 1, so the delays are exact
   */
  jitter?: null | number
}

/**
 * Repeats a task after each failed execution. After a successful one, and when maxRetries or maxTotalTime is reached, it
 * decides nothing. Then the repetition ends, or in mergeRepeatStrategies, the next strategy decides
 */
export function repeatStrategyRetry({
  maxRetries,
  maxTotalTime,
  delays,
  jitter,
}: RepeatStrategyRetryOptions): TaskRepeatStrategy {
  checkRetryOptions(maxRetries, maxTotalTime, jitter)

  function decideAfter({
    clock,
    lastFailedRuns,
    timeLastFailedRunsStart,
  }: TaskStatusBase): null | number {
    // After a success, lastFailedRuns is 0 and timeLastFailedRunsStart is null. The types need both checks
    if (!lastFailedRuns || timeLastFailedRunsStart == null) {
      return null
    }
    if (maxRetries != null && lastFailedRuns > maxRetries) {
      return null
    }
    const delay = addJitter(getRetryDelay(delays, lastFailedRuns - 1), jitter)
    const totalTime = clock.time.value() + delay - timeLastFailedRunsStart
    return maxTotalTime != null && totalTime > maxTotalTime ? null : delay
  }

  // Only decideAfter looks at the status, so the decision before each execution is the same object
  const decisionBefore: TaskRepeatStrategyBefore = { delay: decideAfter }
  return function retryStrategy() {
    return decisionBefore
  }
}

function checkRetryOptions(
  maxRetries: null | undefined | number,
  maxTotalTime: null | undefined | number,
  jitter: null | undefined | number,
): void {
  if (
    maxRetries != null &&
    !(Number.isInteger(maxRetries) && maxRetries >= 0)
  ) {
    throw new Error(
      `[repeatStrategyRetry] maxRetries (${maxRetries}) should be an integer >= 0`,
    )
  }
  // The comparison is negated, so that it also rejects NaN. The comparison maxTotalTime < 0 is false for NaN
  if (maxTotalTime != null && !(maxTotalTime >= 0)) {
    throw new Error(
      `[repeatStrategyRetry] maxTotalTime (${maxTotalTime}) should be >= 0`,
    )
  }
  if (jitter != null && !(Number.isFinite(jitter) && jitter >= 1)) {
    throw new Error(
      `[repeatStrategyRetry] jitter (${jitter}) should be a finite number >= 1`,
    )
  }
}

function getRetryDelay(
  delays: null | undefined | number[] | RetryDelaysExponential,
  retryIndex: number,
): number {
  if (delays == null) {
    return 0
  }
  if (Array.isArray(delays)) {
    const indexLast = delays.length - 1
    return indexLast < 0 ? 0 : delays[Math.min(retryIndex, indexLast)]
  }
  const { min, max, mult } = delays
  // After many retries, the power is Infinity. With min = 0, the product would then be NaN
  const factor = Math.min(
    (mult ?? MULT_DEFAULT) ** retryIndex,
    Number.MAX_VALUE,
  )
  return Math.min(min * factor, max)
}

/** Gives a random value from delay / jitter to delay * jitter */
function addJitter(delay: number, jitter: null | undefined | number): number {
  if (jitter == null) {
    return delay
  }
  const min = delay / jitter
  const max = delay * jitter
  return min + Math.random() * (max - min)
}
