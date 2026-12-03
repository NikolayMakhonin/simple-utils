import type { TaskRepeatStrategy } from './types'

export type RetryDelaysExponential = {
  min: number
  max: number
  mult?: null | number
}

export type RepeatStrategyRetryOptions = {
  /** How many times a failed execution repeats, an integer >= 0; null - without a limit */
  maxRetries?: null | number
  /** The time since the first start of the current run (status.timeFirstStart) after which no execution repeats, >= 0; null - without a limit */
  maxTotalTime?: null | number
  delays: null | undefined | number[] | RetryDelaysExponential
  /**
   * Random multiplicative jitter factor (>= 1): result uniformly distributed
   * in [value / jitter, value * jitter].
   * 1 or null disables jitter.
   */
  jitter?: null | number
}

/** Retries on failure with configurable delay, max retries, and max total time */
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
  return function retryStrategy(status) {
    const failedRuns = status.lastFailedRuns ?? 0

    if (
      (maxRetries != null && failedRuns > maxRetries) ||
      (maxTotalTime != null &&
        status.timeFirstStart != null &&
        status.clock.time.value() - status.timeFirstStart > maxTotalTime)
    ) {
      return { stop: true }
    }

    return {
      delay: status => {
        if (status.lastSuccessRuns) {
          return { stop: true }
        }

        if (
          !status.lastFailedRuns ||
          delays == null ||
          (Array.isArray(delays) && delays.length === 0)
        ) {
          return undefined
        }

        const retryIndex = status.lastFailedRuns - 1

        let value: number
        if (Array.isArray(delays)) {
          value = delays[Math.min(retryIndex, delays.length - 1)]
        } else {
          const mult = delays.mult ?? 2
          value = Math.min(delays.min * mult ** retryIndex, delays.max)
        }
        if (jitter != null && jitter !== 1) {
          const lo = value / jitter
          const hi = value * jitter
          value = lo + Math.random() * (hi - lo)
        }

        return value
      },
    }
  }
}
