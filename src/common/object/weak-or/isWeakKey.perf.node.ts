import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { isWeakKey } from './isWeakKey'

describe('isWeakKey perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  function createRepeatedCall(value: unknown) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = isWeakKey
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (target(value)) {
          count++
        }
      }
      return count
    }
  }

  it('isWeakKey on nullish values, an object, a function, a string, and a number', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(null),
        createRepeatedCall(undefined),
        createRepeatedCall({}),
        createRepeatedCall(() => {}),
        createRepeatedCall('key'),
        createRepeatedCall(1),
      ],
    })
    console.log(
      '[test][isWeakKey] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [162 +/- 0, 162 +/- 0, 324 +/- 0, 324 +/- 0, 324 +/- 0, 324 +/- 0]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
