import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { arrayFilterFast } from './arrayFilterFast'

describe('arrayFilterFast perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // Each call gets another array, as the callers pass different arrays
  const ARRAYS_COUNT = 16
  const ITEMS_COUNT = 8

  function isPositive(value: number): boolean {
    return value > 0
  }

  function createArrays(
    getItem: (arrayIndex: number, itemIndex: number) => number,
  ) {
    return Array.from({ length: ARRAYS_COUNT }, (_, arrayIndex) =>
      Array.from({ length: ITEMS_COUNT }, (__, itemIndex) =>
        getItem(arrayIndex, itemIndex),
      ),
    )
  }

  function createRepeatedCall(arrays: number[][]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = arrayFilterFast
    // The callers keep the result
    let result: number[] = []
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        result = target(arrays[i % ARRAYS_COUNT], isPositive)
      }
      return result
    }
  }

  it('arrayFilterFast when every item passes, one item fails, and every item fails', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(
          createArrays(
            (arrayIndex, itemIndex) => arrayIndex * ITEMS_COUNT + itemIndex + 1,
          ),
        ),
        createRepeatedCall(
          createArrays((arrayIndex, itemIndex) =>
            itemIndex === ITEMS_COUNT / 2
              ? 0
              : arrayIndex * ITEMS_COUNT + itemIndex + 1,
          ),
        ),
        createRepeatedCall(
          createArrays(
            (arrayIndex, itemIndex) =>
              -(arrayIndex * ITEMS_COUNT + itemIndex + 1),
          ),
        ),
      ],
    })
    console.log(
      '[test][arrayFilterFast] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval: [2709 +/- 39, 11564 +/- 1336, 6795 +/- 618]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval: [0 +/- 0, 28000 +/- 0, 3200 +/- 0]
  })
})
