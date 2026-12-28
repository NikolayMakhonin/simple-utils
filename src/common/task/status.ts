import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { IClock } from 'src/common/time/clock'
import { taskSuccessPredicateDefault } from './taskSuccessPredicateDefault'
import type {
  SuccessPredicateResult,
  TaskStatusBase,
  TaskSuccessPredicate,
} from './types'

/** How a run has ended. A status has these fields too, so it can stand for the outcome of its last run */
export type TaskOutcome<Result> = {
  readonly lastHasError: boolean
  readonly lastError?: unknown
  readonly lastResult?: Result
}

export function taskOutcomeOfResult<Result>(
  result: Result,
): TaskOutcome<Result> {
  return { lastHasError: false, lastError: undefined, lastResult: result }
}

export function taskOutcomeOfError(error: unknown): TaskOutcome<never> {
  return { lastHasError: true, lastError: error, lastResult: undefined }
}

/**
 * Gives the status before the first run
 * @param fieldsExtra The fields that Status has beside those of TaskStatusBase
 */
export function taskStatusCreate<Status extends TaskStatusBase>(
  abortSignal: IAbortSignalFast,
  clock: IClock,
  fieldsExtra: Omit<Status, keyof TaskStatusBase>,
): Status {
  return {
    abortSignal,
    clock,
    isRunning: false,
    isAborted: false,
    timeFirstStart: null,
    timeLastStartCompleted: null,
    timeLastStart: null,
    timeLastEnd: null,
    timeLastSuccess: null,
    timeLastFailed: null,
    lastFailedReason: undefined,
    lastHasError: false,
    totalStarts: 0,
    timeLastFailedRunsStart: null,
    ...fieldsExtra,
  } as Status
}

/** Gives the status after the start of a run, whose signal is abortSignal */
export function taskStatusStart<Status extends TaskStatusBase>(
  status: Status,
  abortSignal: IAbortSignalFast,
  time: number,
): Status {
  return {
    ...status,
    abortSignal,
    isRunning: true,
    isAborted: false,
    timeFirstStart: status.timeFirstStart ?? time,
    timeLastStart: time,
    totalStarts: status.totalStarts + 1,
  }
}

/** Gives the status after the end of the run in progress. If successPredicate throws, its error becomes that of the run */
export function taskStatusEnd<Result, Status extends TaskStatusBase<Result>>(
  statusStarted: Status,
  { lastHasError, lastError, lastResult }: TaskOutcome<Result>,
  isAborted: boolean,
  successPredicate: undefined | null | TaskSuccessPredicate<Result>,
): Status {
  let status: Status = {
    ...statusStarted,
    isRunning: false,
    isAborted,
    lastHasError,
    lastError,
    lastResult,
    timeLastStartCompleted: statusStarted.timeLastStart,
    timeLastEnd: statusStarted.clock.time.value(),
  }
  let success: true | SuccessPredicateResult
  try {
    success = (successPredicate ?? taskSuccessPredicateDefault)(status)
  } catch (error) {
    console.error('[taskStatusEnd] successPredicate failed', error)
    status = { ...status, ...taskOutcomeOfError(error) }
    success = { reason: error }
  }
  return { ...status, ...getFieldsOfSuccess(status, success) }
}

/** Gives the fields of the status that depend on whether the run was successful */
function getFieldsOfSuccess(
  status: TaskStatusBase,
  success: true | SuccessPredicateResult,
) {
  if (success === true || success.success) {
    return {
      timeLastSuccess: status.timeLastEnd,
      lastFailedReason: undefined,
      lastSuccessRuns: (status.lastSuccessRuns ?? 0) + 1,
      lastFailedRuns: 0,
      timeLastFailedRunsStart: null,
    }
  }
  return {
    timeLastFailed: status.timeLastEnd,
    lastFailedReason: success.reason,
    lastSuccessRuns: 0,
    lastFailedRuns: (status.lastFailedRuns ?? 0) + 1,
    timeLastFailedRunsStart:
      status.timeLastFailedRunsStart ?? status.timeLastStartCompleted,
  }
}
