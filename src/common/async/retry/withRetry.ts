import { EMPTY_FUNC } from 'src/common/constants'
import { createTask, type TaskOptionsBase } from 'src/common/task/TaskBase'
import {
  type TaskOptionsRepeated,
  TaskRepeated,
} from 'src/common/task/TaskRepeated'
import type { TaskFuncOptions } from 'src/common/task/types'
import type { PromiseLikeOrValue } from 'src/common/types/common'

export type WithRetryFunc<Result> = (
  options: TaskFuncOptions,
) => PromiseLikeOrValue<Result>

export type WithRetryOptions<Result> = TaskOptionsBase<Result> & {
  readonly func: WithRetryFunc<Result>
  /** Decides whether and when func is called again. Without it, func is called once */
  readonly repeatStrategy?: null | TaskOptionsRepeated<Result>['repeatStrategy']
}

/**
 * Calls func, and calls it again as repeatStrategy decides. Gives the result or the error of the last call.
 * If abortSignal aborts, no further call starts, and the promise rejects with the reason of the abort, also if func gives a
 * result after it
 */
export function withRetry<Result>(
  options: WithRetryOptions<Result>,
): Promise<Result> {
  const task = createTask<null, Result>(
    (_, funcOptions) => options.func(funcOptions),
    null,
    options,
  )
  return new TaskRepeated(task, {
    ...options,
    // A strategy that decides nothing lets the task execute once
    repeatStrategy: options.repeatStrategy ?? EMPTY_FUNC,
  }).run()
}
