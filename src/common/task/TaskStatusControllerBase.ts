import {
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { AbortControllerReusable } from 'src/common/async/abort/AbortControllerReusable'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { promiseRejected } from 'src/common/async/promise/rejectAsResolve'
import { EMPTY_FUNC } from 'src/common/constants'
import { type Invalidate, type Listener, Subject } from 'src/common/rx'
import { clockReal, type IClock } from 'src/common/time/clock'
import type { PromiseLikeOrValue, Unsubscribe } from 'src/common/types/common'
import { taskSuccessPredicateDefault } from './taskSuccessPredicateDefault'
import type {
  ITaskStatusControllerBase,
  SuccessPredicateResult,
  TaskStatusBase,
  TaskStatusControllerBaseOptions,
  TaskSuccessPredicate,
} from './types'

// The reason with which the signal of each run aborts when the run has ended. All runs share this error. With a new one for
// each run, a run took 4 to 14 times as long in Node.js 22
const ABORT_REASON_ENDED = /* @__PURE__ */ new AbortError(
  '[TaskStatusControllerBase] the run has ended',
)

/** The fields of the status that tell how an execution or a run has ended */
type TaskOutcome<Result> = Pick<
  TaskStatusBase<Result>,
  'lastHasError' | 'lastError' | 'lastResult'
>

/**
 * Makes the runs of a task and keeps its status. If a listener of the status throws, the error is written to the console,
 * and changes nothing for the task and for the other listeners
 */
export class TaskStatusControllerBase<
  Result = void,
  Status extends TaskStatusBase<Result> = TaskStatusBase<Result>,
> implements ITaskStatusControllerBase<Result, Status> {
  readonly #abortController: AbortControllerReusable
  readonly #successPredicate: TaskSuccessPredicate<Result>
  readonly #events: Subject<Status>
  #status: Status
  // The promise of the run in progress, or of the last one
  #runPromise!: Promise<Result>
  // Whether a run has called its function. The status does not tell this, because an abort at the start of a run comes
  // before the call
  #hasExecuted = false

  /** @param initialStatus The fields that Status has beside those of TaskStatusBase. The controller never changes them */
  constructor(
    initialStatus: Omit<Status, keyof TaskStatusBase>,
    options?: null | TaskStatusControllerBaseOptions<Result>,
  ) {
    this.#abortController = new AbortControllerReusable(options)
    this.#successPredicate =
      options?.successPredicate ?? taskSuccessPredicateDefault
    this.#status = {
      abortSignal: this.#abortController.signal,
      clock: options?.clock ?? clockReal,
      timeFirstStart: null,
      isRunning: false,
      isAborted: false,
      timeLastStartCompleted: null,
      timeLastStart: null,
      timeLastEnd: null,
      timeLastSuccess: null,
      timeLastFailed: null,
      lastFailedReason: undefined,
      lastHasError: false,
      totalStarts: 0,
      timeLastFailedRunsStart: null,
      ...initialStatus,
    } as Status
    const abortSignal = options?.abortSignal
    this.#events = new Subject<Status>({
      // A listener can call run() or abort(), and they report again. This inner report emits nothing. The outer one then
      // goes on with the changed status
      actionOnCircular: false,
      // This signal can abort the run without a call of abort(). It can also live as long as the program. So a subscription
      // to it that lasts longer than the listeners would keep each task in memory
      startStopNotifier:
        abortSignal &&
        (() =>
          // An aborted signal calls the callback at once. The first listener would then get the same status twice
          abortSignal.aborted
            ? undefined
            : abortSignal.subscribe(() => {
                this.#report()
              })),
    })
  }

  get status(): Status {
    return this.#status
  }

  subscribe(
    listener: Listener<Status>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    const listenerSafe = logErrors(listener)
    const unsubscribe = this.#events.subscribe(
      listenerSafe,
      invalidate && logErrors(invalidate),
    )
    listenerSafe(this.#status)
    return unsubscribe
  }

  /** Gives the status to the listeners */
  #report(): void {
    let status: Status
    do {
      status = this.#status
      void this.#events.emit(status)
      // If a listener has changed the status, all listeners get the changed one now
    } while (status !== this.#status)
  }

  #start(): void {
    const time = this.clock.time.value()
    this.#status = {
      ...this.#status,
      abortSignal: this.abortSignal,
      isRunning: true,
      isAborted: false,
      timeFirstStart: this.#status.timeFirstStart ?? time,
      timeLastStart: time,
      totalStarts: this.#status.totalStarts + 1,
    }
    this.#report()
  }

  /** Ends the run with the outcome of its last execution, and gives the status at this end */
  #end(outcome: TaskOutcome<Result>): Status {
    let status: Status = {
      ...this.#status,
      ...outcome,
      isRunning: false,
      isAborted: this.#status.abortSignal.aborted,
      timeLastStartCompleted: this.#status.timeLastStart,
      timeLastEnd: this.clock.time.value(),
    }
    let success: true | SuccessPredicateResult
    try {
      success = this.#successPredicate(status)
    } catch (error) {
      console.error('[TaskStatusControllerBase] successPredicate failed', error)
      // Its error becomes the error of the run, so that the run still ends
      status = {
        ...status,
        lastHasError: true,
        lastError: error,
        lastResult: undefined,
      }
      success = { reason: error }
    }
    status = { ...status, ...getFieldsOfSuccess(status, success) }
    this.#status = status
    // Work that func has left running can stop now
    this.abort(ABORT_REASON_ENDED)
    return status
  }

  run(
    func: (isFirst: boolean) => PromiseLikeOrValue<Result>,
    hasPendingRun?: null | (() => boolean),
  ): Promise<Result> {
    if (this.#status.isRunning) {
      return this.#runPromise
    }
    if (this.abortSignal.aborted) {
      // Only the option abortSignal leaves the signal aborted, and then for ever
      const promiseAborted = promiseRejected(this.abortSignal.reason)
      promiseAborted.catch(EMPTY_FUNC)
      return promiseAborted
    }
    const { promise, resolve } = new ManualPromise<Result>()
    // The status keeps the error, so a caller can ignore the promise
    promise.catch(EMPTY_FUNC)
    // Before the start, because the listeners and func can call run(), and these calls get this run
    this.#runPromise = promise
    this.#start()
    resolve(this.#execute(func, hasPendingRun))
    return promise
  }

  /** Calls func, again and again as long as hasPendingRun gives true, and then ends the run */
  async #execute(
    func: (isFirst: boolean) => PromiseLikeOrValue<Result>,
    hasPendingRun: undefined | null | (() => boolean),
  ): Promise<Result> {
    let outcome: TaskOutcome<Result>
    while (true) {
      try {
        // A listener can have aborted the run when it got the start
        this.#status.abortSignal.throwIfAborted()
        const isFirst = !this.#hasExecuted
        this.#hasExecuted = true
        outcome = {
          lastHasError: false,
          lastError: undefined,
          // eslint-disable-next-line no-await-in-loop -- The next execution starts only after the end of this one
          lastResult: await func(isFirst),
        }
      } catch (error) {
        outcome = {
          lastHasError: true,
          lastError: error,
          lastResult: undefined,
        }
      }
      const { abortSignal } = this
      // Only the option abortSignal leaves this signal aborted. No execution comes after that
      if (abortSignal.aborted || !hasPendingRun?.()) {
        break
      }
      if (this.#status.abortSignal !== abortSignal) {
        // An abort() has ended the last execution. The next one gets the new signal
        this.#status = { ...this.#status, abortSignal }
        this.#report()
      }
    }
    // Right after the last call of hasPendingRun, without an await. A call of run() in between would get no execution
    const status = this.#end(outcome)
    if (status.lastHasError) {
      throw status.lastError
    }
    return status.lastResult as Result
  }

  wait(): Promise<void> {
    if (!this.#status.isRunning) {
      return Promise.resolve()
    }
    return this.#runPromise.then(EMPTY_FUNC, EMPTY_FUNC)
  }

  abort(reason?: unknown): void {
    try {
      this.#abortController.abort(reason)
    } finally {
      // Also if a callback of the signal throws, because at the end of a run, the listeners learn of the end by this report
      this.#report()
    }
  }

  get abortSignal(): IAbortSignalFast {
    return this.#abortController.signal
  }

  get clock(): IClock {
    return this.#status.clock
  }
}

/** Makes a callback of a listener log its errors, so that they stop neither the task nor the reports to the others */
function logErrors<Args extends unknown[]>(
  callback: (...args: Args) => unknown,
): (...args: Args) => void {
  return (...args) => {
    try {
      void callback(...args)
    } catch (error) {
      console.error(
        '[TaskStatusControllerBase][subscribe] a listener of the status failed',
        error,
      )
    }
  }
}

/** Gives the fields of the status that depend on whether the run was successful */
function getFieldsOfSuccess(
  status: TaskStatusBase,
  success: true | SuccessPredicateResult,
) {
  if (success === true || success.success) {
    return {
      timeLastSuccess: status.timeLastEnd,
      lastFailedReason: undefined,
      lastSuccessRuns: (status.lastSuccessRuns ?? 0) + 1,
      lastFailedRuns: 0,
      timeLastFailedRunsStart: null,
    }
  }
  return {
    timeLastFailed: status.timeLastEnd,
    lastFailedReason: success.reason,
    lastSuccessRuns: 0,
    lastFailedRuns: (status.lastFailedRuns ?? 0) + 1,
    timeLastFailedRunsStart:
      status.timeLastFailedRunsStart ?? status.timeLastStartCompleted,
  }
}
