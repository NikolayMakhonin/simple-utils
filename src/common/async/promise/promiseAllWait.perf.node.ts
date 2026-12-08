import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { promiseAllWait } from './promiseAllWait'

describe('promiseAllWait perf', () => {
  // The function calcPerformanceAsync awaits each measured function, which took 378 cycles for the empty function,
  // about a tenth of a call, so each measured function makes many calls, against which that await is small
  const CALLS_COUNT = 100

  it('promiseAllWait on fulfilled promises and on promises with a rejected one', async () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = promiseAllWait
    // Settled promises keep no reaction of a call, so every call reads their results anew
    const promisesFew = [
      Promise.resolve(0),
      Promise.resolve(1),
      Promise.resolve(2),
    ]
    const promisesMany = Array.from({ length: 16 }, (_, i) =>
      Promise.resolve(i),
    )
    const rejected = Promise.reject(new Error('reason'))
    // Without a handler Node would report the rejection as unhandled before the first call
    rejected.catch(() => {})
    const promisesWithRejected = [
      Promise.resolve(0),
      rejected,
      Promise.resolve(2),
    ]
    // The callers use the values or the error that each call gives
    let output: unknown = null
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(promisesFew)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await target(promisesMany)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            try {
              await target(promisesWithRejected)
            } catch (error) {
              output = error
            }
          }
        },
      ],
    })
    console.log(
      '[test][promiseAllWait] measured 3 and 16 fulfilled promises, and 3 promises with a rejected one' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [352375 +/- 4568, 1476006 +/- 24135, 478069 +/- 935]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [205752 +/- 0, 548992 +/- 0, 205752 +/- 0]
  })
})
