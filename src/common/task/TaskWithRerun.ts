import {
  type ArgsDefault,
  type ITaskBaseWithArgs,
  type ITaskRerun,
  type TaskFunc,
  type TaskRunOptionsBase,
  type TaskStatusBase,
} from './types'
import { TaskBase, type TaskOptionsBase } from './TaskBase'
import { type ITaskWrapperSource, TaskWrapper } from './TaskWrapper'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'

export interface ITaskWithRerun<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends ITaskBaseWithArgs<Args, Result, RunOptions, Status>, ITaskRerun {}

export class TaskWithRerun<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
>
  extends TaskWrapper<Args, Result, RunOptions>
  implements ITaskWithRerun<Args, Result, RunOptions>
{
  /** Whether the run owes the calls of run() so far an execution of the wrapped task that starts after them */
  #isRunRequested: boolean = false

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options?: null | TaskOptionsBase<Result>,
  ) {
    super(task, {
      statusController: new TaskStatusControllerBase({}, options),
    })
  }

  protected override runInternal(): Promise<Result> {
    // While the wrapped task runs an execution that another caller started,
    // the calls of run() so far get another execution after it, also when it fails.
    // Otherwise the execution that starts here serves them
    this.#isRunRequested = this.statusInner.isRunning
    return super.runInternal()
  }

  override run(options?: null | RunOptions): Promise<Result> {
    if (this.status.isRunning) {
      // The run owes this call an execution of the wrapped task that starts after it
      this.#isRunRequested = true
    }
    return super.run(options)
  }

  override skipRerun(): void {
    // The run no longer owes an execution to the calls of run() before this one
    this.#isRunRequested = false
    super.skipRerun()
  }

  override abort(reason?: any): void {
    // The abort cancels the execution that the calls of run() before it wait for
    this.#isRunRequested = false
    super.abort(reason)
  }

  protected override hasPendingRun(): boolean {
    return this.#isRunRequested
  }
}

export type CreateTaskRerunResult<Args = ArgsDefault, Result = void> = {
  base: ITaskBaseWithArgs<Args, Result>
  rerun: ITaskWithRerun<Args, Result>
}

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
