import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { isNotNullish, isNullish } from './isNullish'

describe('isNullish perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  // A helper of its own for each function, because the closures of one function literal share their feedback in V8,
  // so a call site that saw both functions would make real calls, while a caller calls one of them directly
  function createRepeatedIsNullish(value: unknown) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = isNullish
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

  function createRepeatedIsNotNullish(value: unknown) {
    const target = isNotNullish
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

  it('isNullish and isNotNullish on nullish values and an object', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedIsNullish(null),
        createRepeatedIsNullish(undefined),
        createRepeatedIsNullish({}),
        createRepeatedIsNotNullish(null),
        createRepeatedIsNotNullish({}),
      ],
    })
    console.log(
      '[test][isNullish] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [189 +/- 0, 216 +/- 0, 162 +/- 0, 162 +/- 0, 189 +/- 0]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
