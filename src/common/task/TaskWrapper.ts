import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { Invalidate, Listener } from 'src/common/rx'
import type { IClock } from 'src/common/time/clock'
import type { Unsubscribe } from 'src/common/types/common'
import type {
  ArgsDefault,
  ITaskArgs,
  ITaskBase,
  ITaskDelay,
  ITaskRepeat,
  ITaskRerun,
  ITaskStatusControllerBase,
  TaskRunOptionsBase,
  TaskStatusBase,
} from './types'

/** A task that a TaskWrapper can take. It can have waits, repetitions, and reruns of its own */
export type ITaskWrapperSource<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = ITaskBase<Result, RunOptions, Status> &
  Partial<ITaskArgs<Args> & ITaskDelay & ITaskRepeat & ITaskRerun>

/**
 * A task around another task. It has runs and a status of its own, and the methods of every kind of task. If the wrapped
 * task lacks one of the methods that skip something, a call of this method does nothing. If it lacks args, an access to
 * args throws
 */
export interface ITaskWrapper<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends
    ITaskBase<Result, RunOptions, Status>,
    ITaskArgs<Args>,
    ITaskDelay,
    ITaskRepeat,
    ITaskRerun {
  readonly supportsArgs: boolean
  readonly supportsDelay: boolean
  readonly supportsRepeat: boolean
  readonly supportsRerun: boolean
}

export type TaskWrapperOptions<
  Result = void,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = {
  /** Makes the runs of the wrapper and keeps its status */
  statusController: ITaskStatusControllerBase<Result, Status>
}

/** The base class of tasks that add something to another task, for example a wait. By itself, it adds nothing */
export class TaskWrapper<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> implements ITaskWrapper<Args, Result, RunOptions, Status> {
  protected readonly _task: ITaskWrapperSource<Args, Result, RunOptions, Status>
  readonly #statusController: ITaskStatusControllerBase<Result, Status>
  // The options of the calls of run() that wait for an execution. The next execution takes them
  #runOptions: null | RunOptions = null
  #hasExecuted = false

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options: TaskWrapperOptions<Result, Status>,
  ) {
    this._task = task
    this.#statusController = options.statusController
  }

  get supportsArgs(): boolean {
    return 'args' in this._task
  }

  get supportsDelay(): boolean {
    return 'skipDelay' in this._task
  }

  get supportsRepeat(): boolean {
    return 'skipRepeat' in this._task
  }

  get supportsRerun(): boolean {
    return 'skipRerun' in this._task
  }

  get args(): Args {
    if (!this.supportsArgs) {
      throw new Error('[TaskWrapper] Wrapped task does not support args')
    }
    return this._task.args as Args
  }

  set args(value: Args) {
    if (!this.supportsArgs) {
      throw new Error('[TaskWrapper] Wrapped task does not support args')
    }
    this._task.args = value
  }

  get status(): Status {
    return this.#statusController.status
  }

  protected get statusInner(): Status {
    return this._task.status
  }

  /** Whether the run in progress has executed the wrapped task already. If none is in progress, it is about the last run */
  protected get hasExecuted(): boolean {
    return this.#hasExecuted
  }

  abort(reason?: unknown): void {
    // The calls of run() before the abort get no execution any more, so their options must not reach a later one
    this.#runOptions = null
    this._task.abort(reason)
    this.#statusController.abort(reason)
  }

  get abortSignal(): IAbortSignalFast {
    return this.#statusController.abortSignal
  }

  get clock(): IClock {
    return this.#statusController.clock
  }

  subscribe(
    listener: Listener<Status>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    return this.#statusController.subscribe(listener, invalidate)
  }

  /** What a run of this task does. Here it executes the wrapped task once. A subclass can wait before it, or repeat it */
  protected runInternal(): Promise<Result> {
    this.#hasExecuted = true
    // Only this execution gets the options. Otherwise, an option such as immediate would also act on the later ones
    const options = this.#runOptions
    this.#runOptions = null
    return this._task.run(options)
  }

  /**
   * Whether the run has to call runInternal once more when it has ended, because a call of run() still waits for an
   * execution. After an abort(), no call waits any more
   */
  // eslint-disable-next-line @typescript-eslint/class-methods-use-this -- The answer of a task without reruns. A subclass overrides it
  protected hasPendingRun(): boolean {
    return false
  }

  run(options?: null | RunOptions): Promise<Result> {
    if (!this.status.isRunning) {
      // This call starts a new run. If the run before it has ended without an execution, its options are still here
      this.#hasExecuted = false
      this.#runOptions = null
    }
    // A call without options leaves those of an earlier call as they are
    this.#runOptions = options ?? this.#runOptions
    if (options?.immediate) {
      // Before the start of a new run, because its first execution can start at once. After that, skipDelay() would remove
      // the wait that follows this execution
      this.skipDelay()
    }
    return this.#statusController.run(
      () => this.runInternal(),
      () => this.hasPendingRun(),
    )
  }

  wait(): Promise<void> {
    return this._task.wait()
  }

  async waitIdle(): Promise<void> {
    // A listener can start a new run when it gets the end of a run. Other code can also run the wrapped task itself
    while (this.status.isRunning || this._task.status.isRunning) {
      // eslint-disable-next-line no-await-in-loop -- The next run starts only after the end of this one
      await Promise.all([this.#statusController.wait(), this._task.waitIdle()])
    }
  }

  skipDelay(): void {
    this._task.skipDelay?.()
  }

  skipRepeat(): void {
    this._task.skipRepeat?.()
  }

  skipRerun(): void {
    if (this.#hasExecuted) {
      // The calls of run() since the last execution get no rerun now, so their options must not reach a later execution.
      // The first execution of a run is no rerun, so it keeps its options
      this.#runOptions = null
    }
    this._task.skipRerun?.()
  }
}
