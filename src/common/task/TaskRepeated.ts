import {
  AbortControllerFast,
  AbortError,
  type IAbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import { delay } from 'src/common/async/wait/delay'
import { EMPTY_FUNC } from 'src/common/constants'
import {
  type ArgsDefault,
  type ITaskBaseWithArgs,
  type ITaskDelay,
  type ITaskRepeat,
  type ITaskRerun,
  type TaskRepeatStrategyBefore,
  type TaskRepeatStrategy,
  type TaskFunc,
  type TaskRunOptionsBase,
  type TaskStatusBase,
} from './types'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { callRepeatStrategyDelay } from './callRepeatStrategyDelay'
import { createTaskRerun, type CreateTaskRerunResult } from './TaskWithRerun'
import type { TaskOptionsBase } from './TaskBase'
import { type ITaskWrapperSource, TaskWrapper } from './TaskWrapper'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import {
  type ITaskThrottled,
  type TaskOptionsThrottled,
  TaskThrottled,
} from './TaskThrottled'

export type TaskRunOptionsRepeated = TaskRunOptionsBase & {}

export interface ITaskRepeated<
  Args = ArgsDefault,
  Result = void,
  RunOptions extends TaskRunOptionsRepeated = TaskRunOptionsRepeated,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> extends ITaskBaseWithArgs<Args, Result, RunOptions, Status>,
    ITaskDelay,
    ITaskRepeat,
    ITaskRerun {}

export type TaskOptionsRepeated<
  Result = void,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> = TaskOptionsBase<Result> & {
  readonly repeatStrategy: TaskRepeatStrategy<Result, Status>
}

export class TaskRepeated<
    Args = ArgsDefault,
    Result = void,
    RunOptions extends TaskRunOptionsRepeated = TaskRunOptionsRepeated,
    Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
  >
  extends TaskWrapper<Args, Result, RunOptions>
  implements ITaskRepeated<Args, Result, RunOptions>
{
  readonly #options: TaskOptionsRepeated<Result>
  #delayAbortController: IAbortControllerFast | null = null
  #skipRepeat: boolean = false
  /** Whether a call of run() during the run waits for an execution that starts after it */
  #isRunRequested: boolean = false
  /** Whether the wait that the run in progress begins before its next execution ends at once, for a call of run() with immediate made when no wait was in progress */
  #isDelaySkipped: boolean = false

  constructor(
    task: ITaskWrapperSource<Args, Result, RunOptions, Status>,
    options: TaskOptionsRepeated<Result>,
  ) {
    super(task, {
      statusController: new TaskStatusControllerBase({}, options),
      logLevel: options.logLevel,
    })
    this.#options = options
  }

  private abortDelay(): void {
    if (this.#delayAbortController) {
      this.#delayAbortController.abort()
      this.#delayAbortController = null
    }
  }

  private createDelayAbortSignal(): IAbortSignalFast {
    this.#delayAbortController = new AbortControllerFast()
    if (this.#isDelaySkipped) {
      // A call of run() with immediate came when no wait was in progress, so this wait ends at once,
      // while a delay function still decides whether the loop stops
      this.#isDelaySkipped = false
      this.#delayAbortController.abort()
    }
    return combineAbortSignals(
      this.#delayAbortController.signal,
      this.abortSignal,
    )
  }

  skipDelay(): void {
    this.abortDelay()
    super.skipDelay()
  }

  skipRepeat(): void {
    this.#skipRepeat = true
    this.abortDelay()
  }

  skipRerun(): void {
    // The run no longer owes an execution to the calls of run() before this one
    this.#isRunRequested = false
    super.skipRerun()
  }

  private result(): Result {
    if (this.statusInner.timeLastEnd == null) {
      this.abortSignal.throwIfAborted()
      throw new AbortError('[TaskRepeated] stopped before the first execution')
    }
    if (this.statusInner.lastHasError) {
      throw this.statusInner.lastError
    }
    return this.statusInner.lastResult!
  }

  protected async runInternal(): Promise<Result> {
    // A new loop answers every call of run() before it, because the strategy decides whether it executes
    this.#isRunRequested = false
    try {
      let prevTotalStarts = this.statusInner.totalStarts
      let strategyResult:
        | void
        | undefined
        | null
        | TaskRepeatStrategyBefore<Result>
      while (!this.abortSignal.aborted && !this.#skipRepeat) {
        // If task was started during delay stage, then we should wait idle and run delay with previous strategyResult
        if (
          !this.statusInner.isRunning &&
          prevTotalStarts === this.statusInner.totalStarts
        ) {
          strategyResult = this.#options.repeatStrategy(this.statusInner)

          if (strategyResult?.stop) {
            this.abort(strategyResult.stopReason)
            break
          }
        }

        if (
          this.statusInner.isRunning ||
          prevTotalStarts !== this.statusInner.totalStarts ||
          !strategyResult?.skipRun
        ) {
          try {
            if (
              !this.statusInner.isRunning &&
              prevTotalStarts === this.statusInner.totalStarts
            ) {
              // This execution starts after every call of run() before it and after the wait that it skips
              this.#isRunRequested = false
              this.#isDelaySkipped = false
              await super.runInternal()
            }
            await this.waitIdle()
          } catch {
            // An error of the execution is not rethrown here,
            // because the wrapped task keeps it in its status.
            // The strategy decides from that status whether and when to repeat.
            // At the end, result() throws the error of the last execution, when it failed
          }
          prevTotalStarts = this.statusInner.totalStarts
        }

        if (this.#skipRepeat || this.abortSignal.aborted) {
          break
        }

        const _delay = strategyResult?.delay

        if (typeof _delay === 'number') {
          // A negative delay means no delay.
          // A NaN delay goes on to delay(), which throws for it
          if (_delay >= 0 || Number.isNaN(_delay)) {
            const delayAbortSignal = this.createDelayAbortSignal()
            await delay(_delay, delayAbortSignal, this.clock).catch(EMPTY_FUNC)
            this.abortDelay()
          }
        } else if (typeof _delay === 'function') {
          const delayAbortSignal = this.createDelayAbortSignal()
          const delayResultOrPromise = callRepeatStrategyDelay(
            _delay,
            this.statusInner,
            delayAbortSignal,
          )
          const delayFuncResult = isPromiseLike(delayResultOrPromise)
            ? await delayResultOrPromise
            : delayResultOrPromise

          if (this.#skipRepeat || this.abortSignal.aborted) {
            this.abortDelay()
            break
          }

          if (prevTotalStarts !== this.statusInner.totalStarts) {
            this.abortDelay()
            continue
          }

          let afterDelay: number | null | undefined

          if (typeof delayFuncResult === 'number') {
            afterDelay = delayFuncResult
          } else if (delayFuncResult != null) {
            if (delayFuncResult.stop) {
              this.abort(delayFuncResult.stopReason)
              break
            }
            afterDelay = delayFuncResult.delay
          }

          // A negative delay means no delay.
          // A NaN delay goes on to delay(), which throws for it
          if (
            afterDelay != null &&
            (afterDelay >= 0 || Number.isNaN(afterDelay))
          ) {
            await delay(afterDelay, delayAbortSignal, this.clock).catch(
              EMPTY_FUNC,
            )
          }

          this.abortDelay()
        }
      }
    } finally {
      this.abortDelay()
      this.#skipRepeat = false
    }

    return this.result()
  }

  run(options?: null | RunOptions): Promise<Result> {
    if (this.status.isRunning) {
      // The run owes this call an execution that starts after it: the next execution of the loop,
      // or, when the loop ends before one, a new loop that asks the strategy as for a new run
      this.#isRunRequested = true
    } else {
      // This call starts a new run.
      // A skip of a wait that an earlier run ended without using must not shorten a wait of this run
      this.#isDelaySkipped = false
    }
    if (options?.immediate) {
      // The wait in progress ends at once, or, when none is in progress, the wait that the run begins
      // before its next execution, so that the loop starts that execution without it.
      // The loop runs every execution itself, so that the strategy decides the wait after each of them
      if (this.#delayAbortController == null) {
        this.#isDelaySkipped = true
      }
      this.skipDelay()
    }
    // Calling run() cancels any pending skipRepeat
    this.#skipRepeat = false
    return super.run(options)
  }

  protected hasPendingRun(): boolean {
    return this.#isRunRequested
  }
}

export type CreateTaskRepeatedResult<
  Args = ArgsDefault,
  Result = void,
> = CreateTaskRerunResult<Args, Result> & {
  repeated: ITaskRepeated<Args, Result>
}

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

export type CreateTaskRepeatedThrottledResult<
  Args = ArgsDefault,
  Result = void,
> = CreateTaskRepeatedResult<Args, Result> & {
  throttled: ITaskThrottled<Args, Result>
}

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
