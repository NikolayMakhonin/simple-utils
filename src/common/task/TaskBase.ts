import { type Listener } from 'src/common/rx'
import type { IClock } from 'src/common/time/clock'
import { EMPTY_FUNC } from 'src/common/constants'
import type { Unsubscribe } from 'src/common/types'
import { LogLevel } from 'src/common/debug'
import {
  type ArgsDefault,
  type ITaskBaseWithArgs,
  type TaskFunc,
  type TaskRunOptionsBase,
  type TaskStatusBase,
  type TaskSuccessPredicate,
} from './types'
import { type AbortControllerReusableOptions } from 'src/common/async/abort/AbortControllerReusable'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import { AbortError } from '@flemist/abort-controller-fast'

export type TaskOptionsBase<Result = void> = AbortControllerReusableOptions & {
  readonly clock?: null | IClock
  readonly logLevel?: null | LogLevel
  /**
   * Log error manually or skip it and return false
   * or return error level to log it automatically if error level <= logLevel
   * or return null to determine error level automatically
   */
  readonly logFuncError?:
    | null
    | ((error: any) => Exclude<LogLevel, typeof LogLevel.none> | null | false)
  readonly successPredicate?: null | TaskSuccessPredicate<
    Result,
    TaskStatusBase<Result>
  >
}

export class TaskBase<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsBase = TaskRunOptionsBase,
> implements ITaskBaseWithArgs<Args, Result, RunOptions, TaskStatusBase<Result>>
{
  readonly #options: null | TaskOptionsBase<Result>
  readonly #func: TaskFunc<Args, Result>
  readonly #wait: () => Promise<void>
  readonly #statusController: TaskStatusControllerBase<
    Result,
    TaskStatusBase<Result>
  >
  readonly #execute: (isFirst: boolean) => Promise<Result>
  #args: Args

  constructor(
    func: TaskFunc<Args, Result>,
    args: Args,
    options?: null | TaskOptionsBase<Result>,
  ) {
    this.#options = options ?? null
    this.#func = func
    this.#args = args
    this.#wait = () => this.wait()
    this.#execute = isFirst => this.execute(isFirst)
    this.#statusController = new TaskStatusControllerBase<
      Result,
      TaskStatusBase<Result>
    >({}, this.#options)
  }

  get args(): Args {
    return this.#args
  }

  set args(value: Args) {
    this.#args = value
  }

  get status(): TaskStatusBase<Result> {
    return this.#statusController.status
  }

  abort(reason?: any): void {
    this.#statusController.abort(reason)
  }

  subscribe(listener: Listener<TaskStatusBase<Result>>): Unsubscribe {
    return this.#statusController.subscribe(listener)
  }

  private logError(error: any): void {
    let level = this.#options?.logFuncError?.(error)
    if (level === false) {
      return
    }
    if (level == null) {
      level = error instanceof AbortError ? LogLevel.debug : LogLevel.error
    }
    if (this.#options?.logLevel == null || this.#options.logLevel >= level) {
      if (level <= LogLevel.error) {
        console.error('[TaskBase] the task function failed', error)
      } else if (level <= LogLevel.warn) {
        console.warn('[TaskBase] the task function failed', error)
      } else {
        console.log('[TaskBase] the task function failed', error)
      }
    }
  }

  private async execute(isFirst: boolean): Promise<Result> {
    try {
      return await this.#func(this.#args, {
        abortSignal: this.#statusController.abortSignal,
        clock: this.#statusController.clock,
        isFirst,
      })
    } catch (error) {
      this.logError(error)
      throw error
    }
  }

  run(): Promise<Result> {
    if (this.#statusController.abortSignal.aborted) {
      const rejected = Promise.reject(this.#statusController.abortSignal.reason)
      rejected.catch(EMPTY_FUNC)
      return rejected
    }
    return this.#statusController.run(this.#execute)
  }

  wait(): Promise<void> {
    return this.#statusController.wait()
  }

  waitIdle(): Promise<void> {
    return this.#statusController.wait().then(this.#wait)
  }
}

export function createTask<Args = ArgsDefault, Result = void>(
  func: TaskFunc<Args, Result>,
  args: Args,
  options?: null | TaskOptionsBase<Result>,
): TaskBase<Args, Result> {
  return new TaskBase(func, args, options)
}
