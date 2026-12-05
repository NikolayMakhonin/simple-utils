import { waitMicrotasks } from './waitMicrotasks'
import { type ClockTimeMock } from 'src/common/time/clock-time'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { promiseToAbortSignal } from 'src/common/async/abort/promiseToAbortSignal'
import { EMPTY_FUNC } from 'src/common/constants'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'

export type WaitClockTimeMockOptions = {
  /**
   * A finite duration of the clock, counted from the call,
   * after which the wait ends
   */
  timeout?: null | number
  /**
   * - `number` - N `await Promise.resolve().then()` per iteration, an integer >= 1,
   *   and 1 macrotask in an iteration that finds no timer to advance while the promise waits
   * - `null` - wait 1 macrotask per iteration
   */
  awaitsPerIteration?: null | number
}

/**
 * Runs the timers of a ClockTimeMock as real time would: it sets the clock to each next timer,
 * and before each step lets pending code run, as awaitsPerIteration sets.
 * With a promise, it stops when the promise settles and settles as the promise does.
 * With an abort signal, it resolves when the signal aborts.
 * It also stops when no timer is left and no promise waits, or after timeout
 */
export async function waitClockTimeMock<T = any>(
  clockTimeMock: ClockTimeMock,
  abortSignalOrPromise: PromiseLike<T>,
  options?: null | WaitClockTimeMockOptions,
): Promise<T>
export async function waitClockTimeMock(
  clockTimeMock: ClockTimeMock,
  abortSignal?: null | IAbortSignalFast,
  options?: null | WaitClockTimeMockOptions,
): Promise<void>
export async function waitClockTimeMock<T = any>(
  clockTimeMock: ClockTimeMock,
  abortSignalOrPromise?: null | IAbortSignalFast | PromiseLike<T>,
  options?: null | WaitClockTimeMockOptions,
): Promise<T | void> {
  // An iteration without an await lets no other microtask run.
  // No pending promise can then settle while the loop runs
  if (
    options?.awaitsPerIteration != null &&
    (!Number.isInteger(options.awaitsPerIteration) ||
      options.awaitsPerIteration < 1)
  ) {
    throw new Error(
      `[waitClockTimeMock] awaitsPerIteration (${options.awaitsPerIteration}) should be an integer >= 1`,
    )
  }

  // An infinite timeout would let the loop set the clock to Infinity.
  // Every new timer of the clock would then be due at Infinity
  if (options?.timeout != null && !Number.isFinite(options.timeout)) {
    throw new Error(
      `[waitClockTimeMock] timeout (${options.timeout}) should be a finite number`,
    )
  }

  let promise: PromiseLike<T> | null | undefined
  let abortSignal: IAbortSignalFast | null | undefined

  if (isPromiseLike(abortSignalOrPromise)) {
    promise = abortSignalOrPromise
    abortSignal = promiseToAbortSignal(promise)
  } else {
    promise = null
    abortSignal = abortSignalOrPromise
  }

  const timeEnd =
    options?.timeout == null ? null : clockTimeMock.value() + options.timeout
  while (true) {
    if (options?.awaitsPerIteration != null) {
      for (let i = 0, len = options.awaitsPerIteration; i < len; i++) {
        await Promise.resolve().then(EMPTY_FUNC)
        if (abortSignal?.aborted) {
          break
        }
      }
    } else {
      await waitMicrotasks(abortSignal).catch(EMPTY_FUNC)
    }
    if (abortSignal?.aborted) {
      break
    }
    if (timeEnd != null && clockTimeMock.value() >= timeEnd) {
      break
    }
    let timeNext = clockTimeMock.timeNextQueued
    if (timeNext == null && !promise) {
      break
    }
    if (timeNext == null || (timeEnd != null && timeNext > timeEnd)) {
      timeNext = timeEnd
    }
    if (timeNext != null) {
      clockTimeMock.setValue(timeNext)
    } else if (options?.awaitsPerIteration != null) {
      // No timer is left to advance while the promise waits,
      // so the promise waits for something other than the clock,
      // such as input and output or a timer of the platform.
      // Microtasks alone would never let it settle, nor the timeout of a test fire
      await waitMicrotasks(abortSignal).catch(EMPTY_FUNC)
    }
  }

  return promise ?? void 0
}
