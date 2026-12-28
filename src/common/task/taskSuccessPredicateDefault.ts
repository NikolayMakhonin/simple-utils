import type { SuccessPredicateResult, TaskStatusBase } from './types'

/** Counts each run that has ended without an error as successful */
export function taskSuccessPredicateDefault(
  status: TaskStatusBase,
): true | SuccessPredicateResult {
  return status.lastHasError ? { reason: status.lastError } : true
}
