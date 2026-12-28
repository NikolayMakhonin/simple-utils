import {
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { logTaskError } from './logTaskError'
import { RepeatDelay } from './RepeatDelay'
import {
  type TaskOutcome,
  taskOutcomeOfError,
  taskOutcomeOfResult,
  taskStatusCreate,
  taskStatusEnd,
  taskStatusStart,
} from './status'
import type { TaskOptionsBase } from './TaskBase'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import { createTaskRerun, type CreateTaskRerunResult } from './TaskWithRerun'
import { type ITaskWrapperSource, TaskWrapper } from './TaskWrapper'
import type {
  ArgsDefault,
  ITaskBaseWithArgs,
  ITaskDelay,
  ITaskRepeat,
  ITaskRerun,
  TaskFunc,
  TaskRepeatStrategy,
  TaskRepeatStrategyAfter,
  TaskRepeatStrategyBefore,
  TaskRepeatStrategyDelay,
  TaskRunOptionsBase,
  TaskStatusBase,
} from './types'

export interface ITaskRepeated<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends
    ITaskBaseWithArgs<Args, Result, RunOptions, Status>,
    ITaskDelay,
    ITaskRepeat,
    ITaskRerun {}

export type TaskOptionsRepeated<
  Result = void,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = TaskOptionsBase<Result> & {
  /** Decides when the task repeats, and when the repetition ends */
  // Without NoInfer, a strategy for tasks of every result, such as repeatStrategyRetry(), would give the result of the
  // task the type unknown
  readonly repeatStrategy: TaskRepeatStrategy<NoInfer<Result>, NoInfer<Status>>
}

/**
 * Wraps a task, and executes it again and again, as the strategy decides. All these executions are one run of this task.
 * The run ends with the result or the error of the last execution. If it ends before the first one, run() rejects.
 * Other code can also run the wrapped task itself during this run. The strategy learns the outcome of such an execution
 * too. If it starts during a wait, this wait ends, and begins anew after the execution
 */
export class TaskRepeated<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends TaskWrapper<Args, Result, RunOptions>
  implements ITaskRepeated<Args, Result, RunOptions>
{
  readonly #options: TaskOptionsRepeated<Result>
  readonly #delay: RepeatDelay
  // What the strategy gets. It tells only about the executions since the start of the run, while the status of the wrapped
  // task tells about all of them
  #statusExecutions!: TaskStatusBase<Result>
  // How many starts of the wrapped task this task has counted. If there are more, other code has started an execution
  #totalStartsCounted = 0
  // Whether a call of run() still waits for an execution that starts after this call
  #isRunRequested = false
  // Whether skipRepeat() has been called since the last call of run()
  #isRepeatSkipped = false

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options: TaskOptionsRepeated<Result>,
  ) {
    super(task, {
      statusController: new TaskStatusControllerBase({}, options),
    })
    this.#options = options
    this.#delay = new RepeatDelay(task, this.clock)
  }

  override run(options?: null | RunOptions): Promise<Result> {
    if (!this.status.isRunning) {
      this.#statusExecutions = taskStatusCreate<TaskStatusBase<Result>>(
        this.statusInner.abortSignal,
        this.clock,
        {},
      )
      // A skipDelay() before this call must not remove a wait of the new run
      this.#delay.clearSkip()
    }
    this.#isRunRequested = true
    this.#isRepeatSkipped = false
    return super.run(options)
  }

  override skipDelay(): void {
    this.#delay.skip()
    super.skipDelay()
  }

  override skipRepeat(): void {
    this.#isRepeatSkipped = true
    this.#delay.end()
    super.skipRepeat()
  }

  override skipRerun(): void {
    this.#isRunRequested = false
    super.skipRerun()
  }

  override abort(reason?: unknown): void {
    this.#isRunRequested = false
    // A skipDelay() before the abort must not remove a wait of a run() after it
    this.#delay.clearSkip()
    super.abort(reason)
  }

  protected override hasPendingRun(): boolean {
    return this.#isRunRequested
  }

  protected override async runInternal(): Promise<Result> {
    // From here on, the strategy decides whether the calls of run() up to now get an execution
    this.#isRunRequested = false
    // An abort() gives the status a new signal, and this one stays aborted. So it tells whether this repetition is aborted
    const { abortSignal } = this.status
    let stopReason: unknown
    try {
      stopReason = await this.#repeat(abortSignal)
    } catch (error) {
      // An error of the strategy, or of a delay that it has given. The error of an execution is in #statusExecutions
      logTaskError(
        '[TaskRepeated] the repeat strategy failed',
        error,
        this.#options,
      )
      throw error
    }

    abortSignal.throwIfAborted()
    const status = this.#statusExecutions
    if (status.timeLastEnd == null) {
      const reason: unknown =
        stopReason ??
        new AbortError('[TaskRepeated] stopped before the first execution')
      throw reason
    }
    if (status.lastHasError) {
      throw status.lastError
    }
    return status.lastResult as Result
  }

  /* eslint-disable no-await-in-loop -- Each execution and each wait begins only after the end of the one before it */

  /**
   * Executes the wrapped task and waits, by turns, until the strategy, skipRepeat(), or an abort ends this. Gives the
   * stopReason of the strategy, if there is one
   */
  async #repeat(abortSignal: IAbortSignalFast): Promise<unknown> {
    this.#countExecutionsEnded()
    // Other code can already be running the wrapped task. The calls of run() need an execution that starts after them, so
    // the strategy decides about it when that one has ended
    while (this.#hasExecutionOther) {
      await this.#waitExecutionOther()
      if (abortSignal.aborted) {
        return undefined
      }
    }
    do {
      const decision: TaskRepeatStrategyBefore<Result> =
        this.#options.repeatStrategy(this.#statusExecutions) ?? {}
      if (decision.stop) {
        return decision.stopReason
      }
      if (!decision.skipRun) {
        await this.#execute()
      }
      if (decision.delay == null) {
        return undefined
      }
      const decisionAfter = await this.#waitNext(decision.delay, abortSignal)
      if (decisionAfter.stop) {
        return decisionAfter.stopReason
      }
    } while (!this.#isEnded(abortSignal))
    return undefined
  }

  /** Waits until the next execution is due. If the strategy ends the repetition, it gives a stop */
  async #waitNext(
    delayDecided: number | TaskRepeatStrategyDelay<Result>,
    abortSignal: IAbortSignalFast,
  ): Promise<TaskRepeatStrategyAfter> {
    while (!this.#isEnded(abortSignal)) {
      const decision = await this.#delay.wait(
        delayDecided,
        this.#statusExecutions,
        this.#totalStartsCounted,
        abortSignal,
      )
      if (decision.stop || !this.#hasExecutionOther) {
        return decision
      }
      // The wait has ended early, because other code has started an execution. After it, the whole wait begins anew
      await this.#waitExecutionOther()
    }
    return {}
  }

  /* eslint-enable no-await-in-loop */

  #isEnded(abortSignal: IAbortSignalFast): boolean {
    return abortSignal.aborted || this.#isRepeatSkipped
  }

  /** Executes the wrapped task, and adds the outcome to the status for the strategy */
  async #execute(): Promise<void> {
    // This execution starts after all calls of run() up to now, so none of them waits any more
    this.#isRunRequested = false
    const timeStart = this.clock.time.value()
    const execution = super.runInternal()
    // Not at the end, because a listener of the status can start the next execution right there
    this.#totalStartsCounted = this.statusInner.totalStarts
    const outcome = await execution.then(
      taskOutcomeOfResult<Result>,
      taskOutcomeOfError,
    )
    this.#count(timeStart, outcome)
  }

  /** Whether other code has started an execution of the wrapped task that the status for the strategy does not know */
  get #hasExecutionOther(): boolean {
    return this.statusInner.totalStarts !== this.#totalStartsCounted
  }

  /** Waits for the end of an execution that other code has started, and adds it to the status for the strategy */
  async #waitExecutionOther(): Promise<void> {
    const timeStart = this.clock.time.value()
    // Not this.waitIdle(), because it also waits for this run
    await this._task.waitIdle()
    this.#countExecutionsEnded()
    this.#count(timeStart, this.statusInner)
  }

  #countExecutionsEnded(): void {
    const { isRunning, totalStarts } = this.statusInner
    this.#totalStartsCounted = isRunning ? totalStarts - 1 : totalStarts
  }

  /** Adds an execution of the wrapped task to the status for the strategy, right after the end of this execution */
  #count(timeStart: number, outcome: TaskOutcome<Result>): void {
    const { abortSignal, isAborted } = this.statusInner
    this.#statusExecutions = taskStatusEnd(
      taskStatusStart(this.#statusExecutions, abortSignal, timeStart),
      outcome,
      isAborted,
      this.#options.successPredicate,
    )
  }
}

export type CreateTaskRepeatedResult<
  Args = ArgsDefault,
  Result = void,
> = CreateTaskRerunResult<Args, Result> & {
  /** Wraps `rerun`. Its status tells about whole runs, and a run holds all repetitions */
  repeated: ITaskRepeated<Args, Result>
}

/** Creates a task that calls func, a TaskWithRerun around it, and a TaskRepeated around that one */
export function createTaskRepeated<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options: TaskOptionsRepeated<Result>,
): CreateTaskRepeatedResult<Args, Result> {
  const base = createTaskRerun(func, args, options)
  const repeated = new TaskRepeated(base.rerun, options)
  return {
    ...base,
    repeated,
  }
}
