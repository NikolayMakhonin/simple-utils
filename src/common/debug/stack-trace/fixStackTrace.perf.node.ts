import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { EMPTY_FUNC } from 'src/common/constants'
import { fixStackTrace } from './fixStackTrace'

describe('fixStackTrace perf', () => {
  it('a call that returns a value or a promise, and one that throws a new error, an error from elsewhere, or another value', () => {
    const returning = fixStackTrace((value: number) => value + 1)
    // The promise never settles. The microtasks of settled ones would pile up until the end of the measurement
    const returningPromise = fixStackTrace(() => new Promise(EMPTY_FUNC))
    const throwingError = fixStackTrace(() => {
      throw new Error('reason')
    })
    const throwingErrorOfElsewhere = fixStackTrace(() => {
      const error = new Error('reason')
      error.stack = 'Error: reason\n    at elsewhere (file.js:1:1)'
      throw error
    })
    const throwingValue = fixStackTrace(() => {
      throw 'reason'
    })
    // The test puts the value or the error of each call here, so that the engine cannot skip the work of a call
    let output: unknown = null
    // Vitest sets Error.prepareStackTrace to map every stack through its source maps, which a bundle does not do. This
    // mapping made a call of getStackTrace about 5 times as slow
    const { prepareStackTrace } = Error
    Error.prepareStackTrace = undefined
    try {
      const result = calcPerformance({
        time: 5000,
        timeGc: 1000,
        funcs: [
          () => {},
          // One call lasts many steps of the counter that measures the time, so each measured function makes only one
          () => {
            output = returning(1)
          },
          () => {
            output = returningPromise()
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
              throwingErrorOfElsewhere()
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
      // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95%
      // interval:
      // cycles.absoluteDiff: [9571 +/- 124, 9871 +/- 12, 69970 +/- 413, 49392 +/- 1049, 11885 +/- 86]
      // gc.allocatedBytes.absoluteDiff: [704 +/- 0, 1112 +/- 0, 13264 +/- 0, 7592 +/- 0, 744 +/- 0]
    } finally {
      Error.prepareStackTrace = prepareStackTrace
    }
  })
})
