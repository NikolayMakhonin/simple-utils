import {
  AbortControllerFast,
  AbortError,
  type IAbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import { promiseToAbortable } from 'src/common/async/abort/promiseToAbortable'
import { delay } from 'src/common/async/wait/delay'
import { EMPTY_FUNC } from 'src/common/constants'
import { logTaskError } from './logTaskError'
import type { TaskOptionsBase } from './TaskBase'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import { createTaskRerun, type CreateTaskRerunResult } from './TaskWithRerun'
import { type ITaskWrapperSource, TaskWrapper } from './TaskWrapper'
import type {
  ArgsDefault,
  ITaskBaseWithArgs,
  ITaskDelay,
  ITaskRerun,
  TaskFunc,
  TaskRunOptionsBase,
  TaskStatusBase,
} from './types'

// The reason with which the signal of a wait aborts when the wait has to end early. All waits share this error. With a new one
// for each of them, a run whose wait ends early took 2.9 times as long in Node.js 22
const ABORT_REASON_ENDED = /* @__PURE__ */ new AbortError(
  '[TaskThrottled] the wait before the next execution has ended',
)

/**
 * The options of one call of run(). In place of a throttle option that the call leaves out, the option of the task applies.
 * If several calls wait for the same execution, the smallest throttleTime of these calls counts, and the throttleTimeMax
 * of the last one
 */
export type TaskRunOptionsThrottled = TaskRunOptionsBase & ThrottleOptions

export interface ITaskThrottled<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsThrottled = TaskRunOptionsThrottled,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends
    ITaskBaseWithArgs<Args, Result, RunOptions, Status>,
    ITaskDelay,
    ITaskRerun {}

export type ThrottleOptions = {
  /**
   * An execution starts this time after the last call of run() or after the end of the execution before it, whichever is
   * later. In milliseconds. So calls that come closer together than this time lead to one execution, and there is a pause
   * between two executions, however long they take. If neither the call nor the task has this option, it is 0
   */
  readonly throttleTime?: null | number
  /**
   * Calls of run() that keep coming put an execution off, but at most until this time after the first of them or after the
   * end of the execution before it, whichever is later. In milliseconds. If neither the call nor the task has this option,
   * there is no limit
   */
  readonly throttleTimeMax?: null | number
}

export type TaskOptionsThrottled<Result = void> = TaskOptionsBase<Result> &
  ThrottleOptions

/**
 * Wraps a task, and debounces the calls of run(), as ThrottleOptions describes it. So unlike with the usual throttling, the
 * first call waits too. Other code can also run the wrapped task itself, and the pause follows such an execution too
 */
export class TaskThrottled<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsThrottled = TaskRunOptionsThrottled,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends TaskWrapper<Args, Result, RunOptions>
  implements ITaskThrottled<Args, Result, RunOptions>
{
  readonly #options: TaskOptionsThrottled<Result>
  // Whether a call of run() still waits for an execution that starts after this call. The next four fields tell about all
  // calls that wait: when the first and the last of them came, their smallest throttleTime, and the throttleTimeMax of the
  // last one
  #isRunRequested = false
  #timeFirstRun = 0
  #timeLastRun = 0
  #throttleTime = 0
  #throttleTimeMax = Infinity
  // Null while no wait is in progress
  #abortController: null | IAbortControllerFast = null
  // When the wait in progress ends by itself
  #timeWaitEnd = 0
  // The last execution that this task has started. The run ends with its outcome. The status of the wrapped task can
  // already tell about a later one, which other code has started
  #executionLast!: Promise<Result>

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options?: null | TaskOptionsThrottled<Result>,
  ) {
    super(task, {
      statusController: new TaskStatusControllerBase({}, options),
    })
    this.#options = options ?? {}
  }

  /** When the execution that the calls of run() wait for has to start */
  get #timeNext(): number {
    // This status also tells about the executions that other code has started, so a pause follows them too
    const timeLastEnd = this.statusInner.timeLastEnd ?? -Infinity
    return Math.min(
      Math.max(this.#timeLastRun, timeLastEnd) + this.#throttleTime,
      Math.max(this.#timeFirstRun, timeLastEnd) + this.#throttleTimeMax,
    )
  }

  /**
   * Waits until the given time, or if other code is running the wrapped task, until this run has ended. The wait ends early
   * after #endWait(), and when abortSignal aborts
   */
  async #wait(timeEnd: number, abortSignal: IAbortSignalFast): Promise<void> {
    const abortController = new AbortControllerFast()
    this.#abortController = abortController
    this.#timeWaitEnd = timeEnd
    const waitAbortSignal = combineAbortSignals(
      abortController.signal,
      abortSignal,
    )
    try {
      const promise = this.statusInner.isRunning
        ? promiseToAbortable(waitAbortSignal, this._task.waitIdle())
        : delay(timeEnd - this.clock.time.value(), waitAbortSignal, this.clock)
      // Only an abort rejects the promise, and then the wait is over
      await promise.catch(EMPTY_FUNC)
    } catch (error) {
      // The function delay() throws for a time that no timer can wait, such as NaN. The calls of run() get this error. If
      // they still waited for an execution, the run would begin this wait again and again
      this.#isRunRequested = false
      logTaskError(
        '[TaskThrottled] the wait for the throttle time failed',
        error,
        this.#options,
      )
      throw error
    } finally {
      this.#abortController = null
    }
  }

  /** Ends the wait in progress, if there is one, so that the loop of runInternal() looks at the calls of run() anew */
  #endWait(): void {
    this.#abortController?.abort(ABORT_REASON_ENDED)
  }

  override skipDelay(): void {
    // The calls of run() that wait get their execution now, or right after the one in progress. Later calls cannot put it
    // off, because the smallest throttle time counts. If no call waits, the next one brings its own throttle time
    this.#throttleTime = 0
    this.#endWait()
    super.skipDelay()
  }

  override abort(reason?: unknown): void {
    this.#isRunRequested = false
    super.abort(reason)
  }

  override skipRerun(): void {
    // The first execution of a run is no rerun, so it still comes
    if (this.hasExecuted) {
      this.#isRunRequested = false
      this.#endWait()
    }
    super.skipRerun()
  }

  override run(options?: null | RunOptions): Promise<Result> {
    const time = this.clock.time.value()
    const throttleTime =
      options?.throttleTime ?? this.#options.throttleTime ?? 0
    if (this.#isRunRequested) {
      this.#throttleTime = Math.min(this.#throttleTime, throttleTime)
    } else {
      this.#isRunRequested = true
      this.#timeFirstRun = time
      this.#throttleTime = throttleTime
    }
    this.#timeLastRun = time
    this.#throttleTimeMax =
      options?.throttleTimeMax ?? this.#options.throttleTimeMax ?? Infinity
    if (this.#timeNext < this.#timeWaitEnd) {
      // The options of this call make the wait in progress too long
      this.#endWait()
    }
    return super.run(options)
  }

  protected override async runInternal(): Promise<Result> {
    // An abort() gives the status a new signal, and this one stays aborted. So it tells whether this call is aborted
    const { abortSignal } = this.status
    /* eslint-disable no-await-in-loop -- Each wait begins only after the end of the one before it */
    while (this.#isRunRequested && !abortSignal.aborted) {
      const timeNext = this.#timeNext
      if (!this.statusInner.isRunning && timeNext <= this.clock.time.value()) {
        // This execution starts after all calls of run() up to now, so none of them waits any more
        this.#isRunRequested = false
        this.#executionLast = super.runInternal()
        // If it is the last one, its error comes below
        await this.#executionLast.catch(EMPTY_FUNC)
      } else {
        await this.#wait(timeNext, abortSignal)
      }
    }
    /* eslint-enable no-await-in-loop */

    abortSignal.throwIfAborted()
    return this.#executionLast
  }

  protected override hasPendingRun(): boolean {
    return this.#isRunRequested
  }
}

export type CreateTaskThrottledResult<
  Args = ArgsDefault,
  Result = void,
> = CreateTaskRerunResult<Args, Result> & {
  /** Wraps `rerun`. Its status tells about whole runs, and a run also holds the waits before its executions */
  throttled: ITaskThrottled<Args, Result>
}

/** Creates a task that calls func, a TaskWithRerun around it, and a TaskThrottled around that one */
export function createTaskThrottled<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options?: null | TaskOptionsThrottled<Result>,
): CreateTaskThrottledResult<Args, Result> {
  const base = createTaskRerun(func, args, options)
  const throttled = new TaskThrottled(base.rerun, options)
  return {
    ...base,
    throttled,
  }
}
