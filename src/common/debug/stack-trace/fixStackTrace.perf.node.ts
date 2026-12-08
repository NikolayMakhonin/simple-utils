import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { fixStackTrace } from './fixStackTrace'

describe('fixStackTrace perf', () => {
  it('a call that returns, one that throws an error, and one that throws another value', () => {
    const returning = fixStackTrace((value: number) => value + 1)
    const throwingError = fixStackTrace(() => {
      throw new Error('reason')
    })
    const throwingValue = fixStackTrace(() => {
      throw 'reason'
    })
    // The callers use the value or the error of each call
    let output: unknown = null
    // Vitest sets Error.prepareStackTrace to map every stack through its source maps, which a bundle does not run, and
    // which made a call of getStackTrace about 5 times as slow
    const { prepareStackTrace } = Error
    Error.prepareStackTrace = undefined
    try {
      const result = calcPerformance({
        time: 5000,
        timeGc: 1000,
        funcs: [
          () => {},
          // A call captures the stack of its frames, which lasts many steps of the counter, so each measured function
          // makes one call
          () => {
            output = returning(1)
          },
          () => {
            try {
              throwingError()
            } catch (error) {
              output = error
            }
          },
          () => {
            try {
              throwingValue()
            } catch (error) {
              output = error
            }
          },
        ],
      })
      console.log(
        '[test][fixStackTrace] measured every path' +
          `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
      )
      // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval: [32276 +/- 206, 67157 +/- 521, 68497 +/- 493]
      // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval: [6312 +/- 0, 11264 +/- 0, 11216 +/- 0]
    } finally {
      Error.prepareStackTrace = prepareStackTrace
    }
  })
})
