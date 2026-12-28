import {
  createTaskRepeated,
  type CreateTaskRepeatedResult,
  type TaskOptionsRepeated,
} from './TaskRepeated'
import {
  type ITaskThrottled,
  type TaskOptionsThrottled,
  TaskThrottled,
} from './TaskThrottled'
import type { ArgsDefault, TaskFunc } from './types'

export type CreateTaskRepeatedThrottledResult<
  Args = ArgsDefault,
  Result = void,
> = CreateTaskRepeatedResult<Args, Result> & {
  /** Wraps `repeated`. The throttle time lies between whole runs of `repeated`, never between its repetitions */
  throttled: ITaskThrottled<Args, Result>
}

/** Creates the tasks of createTaskRepeated, and a TaskThrottled around the repeated one */
export function createTaskRepeatedThrottled<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options: TaskOptionsRepeated<Result> & TaskOptionsThrottled<Result>,
): CreateTaskRepeatedThrottledResult<Args, Result> {
  const base = createTaskRepeated(func, args, options)
  const throttled = new TaskThrottled(base.repeated, options)
  return {
    ...base,
    throttled,
  }
}
