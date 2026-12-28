import type { LogLevel } from 'src/common/debug'
import type { Invalidate, Listener } from 'src/common/rx'
import type { Unsubscribe } from 'src/common/types/common'
import { logTaskError } from './logTaskError'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import type {
  ArgsDefault,
  ITaskBaseWithArgs,
  TaskFunc,
  TaskRunOptionsBase,
  TaskStatusBase,
  TaskStatusControllerBaseOptions,
} from './types'

export type TaskOptionsBase<Result = void> =
  TaskStatusControllerBaseOptions<Result> & {
    /** The limit for the levels of the errors that are logged. By default, the errors of all levels are logged */
    readonly logLevel?: null | LogLevel
    /**
     * Gives the level of an error of the task. With false, the error is not logged, for example because this function has
     * logged it itself. With null, the level is debug for an AbortError, and error for every other error
     */
    readonly logFuncError?:
      | null
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An error can be any value, as the reason of PromiseRejectedResult, and code reads its message without a cast
      | ((error: any) => Exclude<LogLevel, typeof LogLevel.none> | null | false)
  }

/** A task that calls a function once in each run */
export class TaskBase<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
> implements ITaskBaseWithArgs<Args, Result, RunOptions> {
  args: Args
  readonly #func: TaskFunc<Args, Result>
  readonly #options: undefined | null | TaskOptionsBase<Result>
  readonly #statusController: TaskStatusControllerBase<Result>

  constructor(
    func: TaskFunc<Args, Result>,
    args: Args,
    options?: null | TaskOptionsBase<Result>,
  ) {
    this.args = args
    this.#func = func
    this.#options = options
    this.#statusController = new TaskStatusControllerBase<Result>({}, options)
  }

  get status(): TaskStatusBase<Result> {
    return this.#statusController.status
  }

  subscribe(
    listener: Listener<TaskStatusBase<Result>>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    return this.#statusController.subscribe(listener, invalidate)
  }

  abort(reason?: unknown): void {
    this.#statusController.abort(reason)
  }

  run(): Promise<Result> {
    return this.#statusController.run(isFirst => this.#execute(isFirst))
  }

  async #execute(isFirst: boolean): Promise<Result> {
    const { abortSignal, clock } = this.status
    try {
      return await this.#func(this.args, { abortSignal, clock, isFirst })
    } catch (error) {
      logTaskError('[TaskBase] the task function failed', error, this.#options)
      throw error
    }
  }

  wait(): Promise<void> {
    return this.#statusController.wait()
  }

  async waitIdle(): Promise<void> {
    // A listener can start a new run when it gets the end of a run
    while (this.status.isRunning) {
      // eslint-disable-next-line no-await-in-loop -- The next run starts only after the end of this one
      await this.wait()
    }
  }
}

export function createTask<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options?: null | TaskOptionsBase<Result>,
): TaskBase<Args, Result> {
  return new TaskBase(func, args, options)
}
