import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { runWithFinally } from './runWithFinally'

describe('runWithFinally perf', () => {
  // A call lasts a few steps of the counter, and calcPerformanceAsync awaits each measured function, so each measured
  // function makes many calls
  const CALLS_COUNT = 100

  const error = new Error('reason')
  function init() {
    return 1
  }
  function func(context: number | undefined) {
    return context
  }
  function funcThrow(): number {
    throw error
  }
  function onFinally() {}

  it('synchronous calls without and with onFinally and init, and with a func that throws', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = runWithFinally
    // The callers use the value or the error that each call gives
    let output: unknown = null
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(null, func, null)
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(null, func, onFinally)
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(init, func, onFinally)
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            try {
              output = target(null, funcThrow, onFinally)
            } catch (caught) {
              output = caught
            }
          }
        },
      ],
    })
    console.log(
      '[test][runWithFinally] measured synchronous calls without and with onFinally and init, and with a func that throws' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [13559 +/- 3269, 22379 +/- 5158, 22505 +/- 5163, 185944 +/- 53455]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [8800 +/- 0, 8800 +/- 0, 8800 +/- 0, 12800 +/- 0]
  })

  it('awaited calls with a func, an init, and an onFinally that return a promise, and with a func that throws before such an onFinally', async () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = runWithFinally
    // Settled promises keep no reaction of a call, so every call reads their results anew
    const resolved = Promise.resolve(1)
    const resolvedVoid = Promise.resolve()
    function initPromise() {
      return resolved
    }
    function funcPromise() {
      return resolved
    }
    function onFinallyPromise() {
      return resolvedVoid
    }
    // The callers use the value or the error that each call gives
    let output: unknown = null
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(null, funcPromise, onFinally)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(initPromise, func, onFinally)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(null, func, onFinallyPromise)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            try {
              await target(null, funcThrow, onFinallyPromise)
            } catch (caught) {
              output = caught
            }
          }
        },
      ],
    })
    console.log(
      '[test][runWithFinally] measured awaited calls with a func, an init, and an onFinally that return a promise, and with a func that throws before such an onFinally' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [64842 +/- 4981, 54790 +/- 5637, 55195 +/- 4491, 367609 +/- 31464]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [53760 +/- 0, 44160 +/- 0, 44160 +/- 0, 48168 +/- 0]
  })
})
