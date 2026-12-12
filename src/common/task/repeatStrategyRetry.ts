import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyBefore,
  TaskStatusBase,
} from './types'

/** Delays that start at min and grow by the factor mult, 2 by default, up to max */
export type RetryDelaysExponential = {
  min: number
  max: number
  mult?: null | number
}

export type RepeatStrategyRetryOptions = {
  /** How many times failed executions in a row repeat, an integer >= 0; null - without a limit */
  maxRetries?: null | number
  /** The time since the start of the first of the failed executions in a row after which no retry starts, >= 0; null - without a limit */
  maxTotalTime?: null | number
  /**
   * The delay of each retry: by its number, with the last delay of the list for the retries after the list,
   * or growing exponentially; null or an empty list - each retry starts after a timer of 0 ms
   */
  delays: null | undefined | number[] | RetryDelaysExponential
  /**
   * Random multiplicative jitter factor (>= 1): result uniformly distributed
   * in [value / jitter, value * jitter].
   * 1 or null disables jitter.
   */
  jitter?: null | number
}

/**
 * Repeats a failed execution after a delay, up to maxRetries and maxTotalTime, which count anew after a success,
 * and decides nothing after a success or past those limits
 */
export function repeatStrategyRetry({
  maxRetries,
  maxTotalTime,
  delays,
  jitter,
}: RepeatStrategyRetryOptions): TaskRepeatStrategy {
  if (
    maxRetries != null &&
    !(Number.isInteger(maxRetries) && maxRetries >= 0)
  ) {
    throw new Error(
      `[repeatStrategyRetry] maxRetries (${maxRetries}) should be an integer >= 0`,
    )
  }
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
  // The retry decides exclusively after an execution, so every call before an execution gets the same decision
  const strategyResult: TaskRepeatStrategyBefore = { delay: retryDelay }
  return function retryStrategy() {
    return strategyResult
  }

  function retryDelay(status: TaskStatusBase): null | number {
    const failedRuns = status.lastFailedRuns
    if (!failedRuns || (maxRetries != null && failedRuns > maxRetries)) {
      return null
    }

    const retryIndex = failedRuns - 1

    let value: number
    if (delays == null || (Array.isArray(delays) && delays.length === 0)) {
      // A timer of 0 ms, so that failures that end in microtasks give other tasks a turn between their retries
      value = 0
    } else if (Array.isArray(delays)) {
      value = delays[Math.min(retryIndex, delays.length - 1)]
    } else {
      const mult = delays.mult ?? 2
      value = Math.min(delays.min * mult ** retryIndex, delays.max)
    }
    if (jitter != null && jitter !== 1) {
      const valueMin = value / jitter
      const valueMax = value * jitter
      value = valueMin + Math.random() * (valueMax - valueMin)
    }

    // No retry starts later than maxTotalTime after the start of the first of the failed executions in a row
    if (
      maxTotalTime != null &&
      status.clock.time.value() + value - status.timeLastFailedRunsStart! >
        maxTotalTime
    ) {
      return null
    }

    return value
  }
}
