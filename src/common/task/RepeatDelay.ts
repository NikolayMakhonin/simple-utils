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
import type { IClock } from 'src/common/time/clock'
import { callRepeatStrategyDelay } from './callRepeatStrategyDelay'
import type {
  ITaskStatus,
  TaskRepeatStrategyAfter,
  TaskRepeatStrategyDelay,
  TaskStatusBase,
} from './types'

// The reason with which the signal of each wait aborts at the end of the wait. All waits share this error. With a new one for
// each wait, a run with one wait took 3 to 5 times as long in Node.js 22
const ABORT_REASON_ENDED = /* @__PURE__ */ new AbortError(
  '[TaskRepeated] the wait before the next execution has ended',
)

/** The waits of a repeated task between the executions of the task that it wraps. At most one wait is in progress */
export class RepeatDelay {
  // The wrapped task
  readonly #task: ITaskStatus
  readonly #clock: IClock
  // Null while no wait is in progress
  #abortController: null | IAbortControllerFast = null
  // How many starts of the wrapped task the caller had counted before the last wait
  #totalStartsCounted = 0
  // How many starts the wrapped task had at a skip() that still has to remove a wait. Null if there is no such call
  #totalStartsSkipped: null | number = null

  constructor(task: ITaskStatus, clock: IClock) {
    this.#task = task
    this.#clock = clock
  }

  /**
   * Waits until the next execution is due, as the strategy has decided. The wait ends early after end() or skip(), when
   * abortSignal aborts, and when other code starts an execution of the wrapped task.
   * @param status What a delay function gets
   * @param totalStartsCounted How many starts of the wrapped task the caller has counted. If there are more, other code has
   * started an execution
   * @returns a stop if the delay function has ended the repetition
   */
  async wait<Status extends TaskStatusBase>(
    delayDecided: number | TaskRepeatStrategyDelay<unknown, Status>,
    status: Status,
    totalStartsCounted: number,
    abortSignal: IAbortSignalFast,
  ): Promise<TaskRepeatStrategyAfter> {
    if (typeof delayDecided === 'number' && delayDecided < 0) {
      // This is no wait. So a skip() before it can still remove the next one
      return {}
    }
    const delayAbortSignal = this.#start(totalStartsCounted, abortSignal)
    try {
      const decisionOrPromise =
        typeof delayDecided === 'number'
          ? delayDecided
          : callRepeatStrategyDelay(delayDecided, status, delayAbortSignal)
      const decision =
        decisionOrPromise instanceof Promise
          ? await this.#watch(decisionOrPromise)
          : decisionOrPromise
      const decisionAfter: TaskRepeatStrategyAfter =
        typeof decision === 'number' ? { delay: decision } : (decision ?? {})
      const { stop, stopReason, delay: milliseconds } = decisionAfter
      if (stop || milliseconds == null) {
        return { stop: true, stopReason }
      }
      await this.#waitTimer(milliseconds, delayAbortSignal)
      return {}
    } finally {
      this.end()
    }
  }

  /** Ends the wait in progress, if there is one */
  end(): void {
    const abortController = this.#abortController
    this.#abortController = null
    abortController?.abort(ABORT_REASON_ENDED)
  }

  /** Ends the wait in progress. If there is none, it removes the next wait, unless an execution starts before it */
  skip(): void {
    const { totalStarts } = this.#task.status
    // The second check is for a call at the very start of an execution by other code, before the subscription of the wait has
    // learned of it. This execution ends the wait anyway, and the call means the wait after it
    if (
      this.#abortController == null ||
      this.#totalStartsCounted !== totalStarts
    ) {
      this.#totalStartsSkipped = totalStarts
    }
    this.end()
  }

  /** Forgets a skip() that still has to remove a wait */
  clearSkip(): void {
    this.#totalStartsSkipped = null
  }

  /** Starts a wait, and gives the signal that aborts when it ends. If it has to end at once, the signal is aborted already */
  #start(
    totalStartsCounted: number,
    abortSignal: IAbortSignalFast,
  ): IAbortSignalFast {
    const abortController = new AbortControllerFast()
    this.#abortController = abortController
    this.#totalStartsCounted = totalStartsCounted
    this.#endAtExecution()
    if (this.#totalStartsSkipped === totalStartsCounted) {
      // No execution has started since the call of skip(), so it means this wait
      this.#totalStartsSkipped = null
      this.end()
    }
    return combineAbortSignals(abortController.signal, abortSignal)
  }

  /** Gives the result of a promise. Meanwhile, the start of an execution by other code ends the wait in progress */
  async #watch<T>(promise: Promise<T>): Promise<T> {
    // The listener gets the present status at once. So an execution that has started already ends the wait too
    const unsubscribe = this.#task.subscribe(() => {
      this.#endAtExecution()
    })
    try {
      return await promise
    } finally {
      unsubscribe()
    }
  }

  #endAtExecution(): void {
    if (this.#task.status.totalStarts !== this.#totalStartsCounted) {
      this.end()
    }
  }

  /**
   * Resolves after a time in milliseconds, or as soon as delayAbortSignal aborts. With 0, it waits for a timer of 0 ms, and
   * with a negative number, for nothing. Throws for a time that no timer can wait, such as NaN
   */
  #waitTimer(
    milliseconds: number,
    delayAbortSignal: IAbortSignalFast,
  ): Promise<void> {
    // For 0, delay() has no timer. Without one, a task whose function needs no timer either would repeat in microtasks, and
    // no other code could run
    const promise =
      milliseconds === 0
        ? promiseToAbortable(
            delayAbortSignal,
            new Promise<void>(resolve => {
              this.#clock.time.setTimeout(resolve, 0)
            }),
          )
        : delay(milliseconds, delayAbortSignal, this.#clock)
    // Only an abort of the signal rejects the promise, and then the wait is over
    return this.#watch(promise).catch(EMPTY_FUNC)
  }
}
