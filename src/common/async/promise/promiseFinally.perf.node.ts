import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { promiseFinally } from './promiseFinally'

describe('promiseFinally perf', () => {
  // The function calcPerformanceAsync awaits each measured function, so each measured function makes many calls,
  // against which that await is small
  const CALLS_COUNT = 100

  it('a null onFinally, and an onFinally after a resolve and after a rejection', async () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = promiseFinally
    // Settled promises keep no reaction of a call, so every call reads their results anew
    const resolved = Promise.resolve(1)
    const rejected = Promise.reject(new Error('reason'))
    // Without a handler Node would report the rejection as unhandled before the first call
    rejected.catch(() => {})
    const resolvedVoid = Promise.resolve()
    function onFinally() {}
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
            output = await target(resolved, null)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(resolved, onFinally)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            try {
              await target(rejected, onFinally)
            } catch (error) {
              output = error
            }
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(resolved, onFinallyPromise)
          }
        },
      ],
    })
    console.log(
      '[test][promiseFinally] measured a null onFinally, and an onFinally after a resolve and after a rejection' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [11726 +/- 625, 26725 +/- 1750, 189022 +/- 8333, 48040 +/- 2910]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [20152 +/- 0, 44952 +/- 0, 44960 +/- 0, 73752 +/- 0]
  })
})
