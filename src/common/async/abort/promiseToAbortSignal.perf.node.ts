import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { promiseToAbortSignal } from './promiseToAbortSignal'

describe('promiseToAbortSignal perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  // The executor of a promise that stays pending, as the promise of a caller does while the caller waits
  function leavePending() {}

  it('promiseToAbortSignal on a pending promise', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = promiseToAbortSignal
    // Each call gets a new promise, because a reused one would collect a reaction per call, so the cost of a call is
    // the difference from the function that only creates the promises
    const promises: Promise<unknown>[] = []
    // The callers keep each signal while they wait for the promise
    const signals: IAbortSignalFast[] = []
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = new Promise(leavePending)
          }
          return promises
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            signals[i] = target(new Promise(leavePending))
          }
          return signals
        },
      ],
    })
    console.log(
      '[test][promiseToAbortSignal] measured the creation of pending promises, and the same with the call' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval: [1922 +/- 1, 6190 +/- 386]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval: [4800 +/- 0, 43144 +/- 0]
  })
})
