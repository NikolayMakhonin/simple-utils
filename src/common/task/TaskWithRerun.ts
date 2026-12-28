import { TaskBase, type TaskOptionsBase } from './TaskBase'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import { type ITaskWrapperSource, TaskWrapper } from './TaskWrapper'
import type {
  ArgsDefault,
  ITaskBaseWithArgs,
  ITaskRerun,
  TaskFunc,
  TaskRunOptionsBase,
  TaskStatusBase,
  TaskStatusControllerBaseOptions,
} from './types'

export interface ITaskWithRerun<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends ITaskBaseWithArgs<Args, Result, RunOptions, Status>, ITaskRerun {}

/** Wraps a task, so that a call of run() during an execution leads to one more execution, as ITaskRerun describes it */
export class TaskWithRerun<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends TaskWrapper<Args, Result, RunOptions>
  implements ITaskWithRerun<Args, Result, RunOptions>
{
  // Whether a call of run() still waits for an execution that starts after this call
  #isRunRequested = false

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options?: null | TaskStatusControllerBaseOptions<Result>,
  ) {
    super(task, {
      statusController: new TaskStatusControllerBase({}, options),
    })
  }

  override run(options?: null | RunOptions): Promise<Result> {
    this.#isRunRequested = true
    return super.run(options)
  }

  protected override runInternal(): Promise<Result> {
    // The execution that starts here serves all calls of run() before it. But if other code is already running the wrapped
    // task, no execution starts here. The one in progress has started before the calls, so they need another one after it
    this.#isRunRequested = this.statusInner.isRunning
    return super.runInternal()
  }

  override skipRerun(): void {
    this.#isRunRequested = false
    super.skipRerun()
  }

  override abort(reason?: unknown): void {
    this.#isRunRequested = false
    super.abort(reason)
  }

  protected override hasPendingRun(): boolean {
    return this.#isRunRequested
  }
}

export type CreateTaskRerunResult<Args = ArgsDefault, Result = void> = {
  /** Calls the function. Its status tells about each single execution */
  base: ITaskBaseWithArgs<Args, Result>
  /** Wraps `base`. Its status tells about whole runs, and a run can hold several executions */
  rerun: ITaskWithRerun<Args, Result>
}

/** Creates a task that calls func, and a TaskWithRerun around it */
export function createTaskRerun<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options?: null | TaskOptionsBase<Result>,
): CreateTaskRerunResult<Args, Result> {
  const base = new TaskBase(func, args, options)
  const rerun = new TaskWithRerun(base, options)
  return {
    base,
    rerun,
  }
}
