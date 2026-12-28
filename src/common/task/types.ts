import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { IObservable } from 'src/common/rx'
import type { IClock } from 'src/common/time/clock'
import type { PromiseLikeOrValue } from 'src/common/types/common'

/** The arguments of a task whose function needs none */
export type ArgsDefault = undefined | null

/**
 * What has happened with a task up to now. A run of a task lasts from its start until the promise of run() settles. The
 * fields about the end of a run, such as lastResult, tell about the last run that has ended. So they keep their values
 * while the next run is in progress.
 * Each time is a value of `clock.time` in milliseconds, or null if there was no such event yet
 */
export type TaskStatusBase<Result = unknown> = {
  /** The signal of the last run. It is aborted when this run is aborted, and also when the run ends in any other way */
  readonly abortSignal: IAbortSignalFast
  readonly clock: IClock
  readonly isRunning: boolean
  /** Whether the last run was aborted. As long as this run is in progress, it is false, also after a call of abort() */
  readonly isAborted: boolean
  readonly timeFirstStart: null | number
  /** When the last run that has ended was started */
  readonly timeLastStartCompleted: null | number
  readonly timeLastStart: null | number
  readonly timeLastEnd: null | number
  /**
   * When the last successful run ended. The option successPredicate of the task decides which runs are successful.
   * Without it, these are the runs that end without an error
   */
  readonly timeLastSuccess: null | number
  /** When the last failed run ended. Each run that is not successful counts as failed */
  readonly timeLastFailed: null | number
  /**
   * Why the run has failed. This is the reason that successPredicate gives, or without this option, the error of the
   * run. After a successful run, it is undefined
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An error can be any value, as the reason of PromiseRejectedResult, and code reads its message without a cast
  readonly lastFailedReason: any
  /** Whether the run ended with an error. The successPredicate of the task can still count it as successful */
  readonly lastHasError: boolean
  /** How many runs have started */
  readonly totalStarts: number
  /** The error of the run. It can be undefined although lastHasError is true, if the task threw undefined */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An error can be any value, as the reason of PromiseRejectedResult, and code reads its message without a cast
  readonly lastError?: any
  /** The result of the run. If lastHasError is true, it is undefined */
  readonly lastResult?: Result
  /** How many runs have been successful in a row, up to the last one. Before the end of the first run, it is missing */
  readonly lastSuccessRuns?: null | number
  /** How many runs have failed in a row, up to the last one. Before the end of the first run, it is missing */
  readonly lastFailedRuns?: null | number
  /** When the first of the runs that lastFailedRuns counts was started. After a successful run, it is null */
  readonly timeLastFailedRunsStart: null | number
}

/** Gives the status of a task, and each change of it to the subscribers */
export interface ITaskStatus<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> extends IObservable<Status> {
  /** For a task that waits or repeats, one run holds all waits and all executions of the function */
  readonly status: Status
}

export type TaskRunOptionsBase = {
  /** Also removes the wait before the next execution, as skipDelay() does. It starts no additional execution */
  readonly immediate?: null | boolean
}

export interface ITaskRun<
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
> {
  /**
   * Starts a run and gives its result or its error. While a run is in progress, the call starts no other one, but gives
   * the result of the one in progress
   */
  run(options?: null | RunOptions): Promise<Result>
  /** Aborts the execution in progress, and cancels the planned ones */
  abort(reason?: unknown): void
  /** Waits for the end of the execution in progress, whatever its result */
  wait(): Promise<void>
  /** Waits until no execution is in progress and none is planned */
  waitIdle(): Promise<void>
}

export interface ITaskBase<
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends ITaskStatus<Result, Status>, ITaskRun<Result, RunOptions> {}

export interface ITaskArgs<Args = ArgsDefault> {
  /** What the function gets in its next execution */
  args: Args
}

export interface ITaskBaseWithArgs<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends ITaskBase<Result, RunOptions, Status>, ITaskArgs<Args> {}

/** A task that waits before some of its executions */
export interface ITaskDelay {
  /**
   * Removes the wait before the next planned execution. So this execution starts at once, or right after the execution
   * in progress. If none is planned, nothing happens
   */
  skipDelay(): void
}

/**
 * A task that executes its function once more if run() is called during an execution. So at least one whole execution
 * starts after each call of run(). Only skipRerun(), abort(), and the strategy of a task that repeats can prevent this
 */
export interface ITaskRerun {
  /** Cancels the execution that is planned because of calls of run() during an execution */
  skipRerun(): void
}

/** A task that executes its function again and again, as its strategy decides */
export interface ITaskRepeat {
  /**
   * Ends the repetition after the execution in progress, or at once during a wait. If a run() during this repetition still
   * waits for an execution, this execution follows at once, as the last one. A later run() starts the repetition again
   */
  skipRepeat(): void
}

/** Whether a run was successful, and if not, why. The reason goes into lastFailedReason of the status */
export type SuccessPredicateResult =
  | { readonly success: true }
  | { readonly success?: null | false; readonly reason: unknown }

/** Decides at the end of each run whether it was successful. True means the same as `{ success: true }` */
export type TaskSuccessPredicate<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = (status: Status) => true | SuccessPredicateResult

/** What a strategy decides before an execution: whether it comes, and when the next one comes after it */
export type TaskRepeatStrategyBefore<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = {
  /** Ends the repetition before this execution */
  readonly stop?: null | boolean
  /** The reason with which a run rejects if the stop comes before its first execution. The default is an AbortError */
  readonly stopReason?: unknown
  /** Leaves this execution out, so the delay after it begins at once */
  readonly skipRun?: null | boolean
  /**
   * The time from the end of this execution to the start of the next one, in milliseconds. With -1, the next one starts
   * at once. With 0, it starts after a timer of 0 ms, so that other code can run between the two.
   * A function decides about the next execution when this one has ended.
   * Without a delay, the repetition ends after this execution
   */
  readonly delay?: null | number | TaskRepeatStrategyDelay<Result, Status>
}

/**
 * Decides after an execution when the next one starts. It can wait before it decides, for example for an event.
 * @param status the same status as the strategy gets
 * @param delayAbortSignal is aborted when the wait has to end early: by skipDelay(), skipRepeat(), or abort(), by a run()
 * with immediate, or because other code has started an execution of the task. This can also happen before the call of this
 * function, so the signal can be aborted from the start. If the function throws the reason of this signal, this is no
 * error. The next execution then starts at once, unless skipRepeat() or abort() has ended the repetition.
 * After the wait, the signal is aborted in any case, so that work which the function has left running can stop
 * @returns the time from this decision to the start of the next execution, as in TaskRepeatStrategyBefore, or a stop. If
 * the function returns nothing, the repetition ends. If other code has started an execution during the wait, the function
 * is called again after this execution, unless the function has ended the repetition
 */
export type TaskRepeatStrategyDelay<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = (
  status: Status,
  delayAbortSignal: IAbortSignalFast,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- A function without a return has the type void
) => PromiseLikeOrValue<void | null | number | TaskRepeatStrategyAfter>

/** What a strategy decides after an execution */
export type TaskRepeatStrategyAfter = {
  /** Ends the repetition */
  readonly stop?: null | boolean
  /** The reason with which a run rejects if the stop comes before its first execution. The default is an AbortError */
  readonly stopReason?: unknown
  /** The time to the start of the next execution, as in TaskRepeatStrategyBefore. Without it, the repetition ends */
  readonly delay?: null | number
}

/**
 * Decides before each execution of a task that repeats. If it returns nothing, the execution comes, and the repetition
 * ends after it.
 * @param status tells about the executions since the start of the current run. Each of them counts as a run in it
 */
export type TaskRepeatStrategy<
  Result = unknown,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = (
  status: Status,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- A function without a return has the type void
) => void | null | TaskRepeatStrategyBefore<Result, Status>

export type TaskFuncOptions = {
  /** Is aborted when the task is aborted, and also when this execution ends in any other way */
  readonly abortSignal: IAbortSignalFast
  readonly clock: IClock
  /** Whether this is the first execution of the task */
  readonly isFirst: boolean
}

/** The function that a task executes */
export type TaskFunc<Args = ArgsDefault, Result = void> = (
  args: Args,
  options: TaskFuncOptions,
) => PromiseLikeOrValue<Result>

export type TaskStatusControllerBaseOptions<Result = void> = {
  /**
   * When it aborts, the run in progress is aborted with the same reason, and no new run can start. Each call of run() then
   * rejects with this reason
   */
  readonly abortSignal?: null | IAbortSignalFast
  /** The default is clockReal */
  readonly clock?: null | IClock
  /**
   * Decides which runs are successful. By default, these are the runs that end without an error. If this function throws,
   * its error becomes the error of the run
   */
  readonly successPredicate?: null | TaskSuccessPredicate<Result>
}

/** The part of a task that makes its runs and keeps its status. What a run does is up to the function that run() gets */
export interface ITaskStatusControllerBase<
  Result = void,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> extends ITaskStatus<Result, Status> {
  /**
   * The signal of the run in progress. If no run is in progress, or if the signal of this run is aborted already, it is
   * the signal that an execution would get if it started now
   */
  readonly abortSignal: IAbortSignalFast
  readonly clock: IClock
  /**
   * Starts a run, which executes func, and gives the result or the error of func. While a run is in progress, run() starts
   * no other one, but gives the result of the one in progress.
   * If hasPendingRun gives true when func has ended, the same run executes func once more. So a task can serve a run()
   * that has come in the meantime. The outcome of the last execution is the outcome of the run.
   * An abort() also cancels the planned executions. So after it, hasPendingRun has to give false until the next run() of
   * the task
   * @param func Its argument tells whether this is the first execution by this controller
   */
  run(
    func: (isFirst: boolean) => PromiseLikeOrValue<Result>,
    hasPendingRun?: null | (() => boolean),
  ): Promise<Result>
  /** Waits for the end of the run in progress, whatever its result */
  wait(): Promise<void>
  /** Aborts the signal of the run in progress. The next run gets a new signal */
  abort(reason?: unknown): void
}
