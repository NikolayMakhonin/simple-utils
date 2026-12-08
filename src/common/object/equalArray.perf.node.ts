import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { equalArray } from './equalArray'

type Pair = [number[], number[]]

describe('equalArray perf', () => {
  // Each call gets another pair of arrays, as a comparison gets different arrays at each call
  const PAIRS_COUNT = 16
  const ITEMS_COUNT = 8
  const PAIRS_EQUAL: Pair[] = []
  const PAIRS_DIFFERENT_LAST: Pair[] = []
  const PAIRS_DIFFERENT_LENGTH: Pair[] = []
  for (let i = 0; i < PAIRS_COUNT; i++) {
    const items: number[] = []
    for (let j = 0; j < ITEMS_COUNT; j++) {
      items.push(i * ITEMS_COUNT + j)
    }
    PAIRS_EQUAL.push([items, [...items]])
    PAIRS_DIFFERENT_LAST.push([items, [...items.slice(0, -1), -1]])
    PAIRS_DIFFERENT_LENGTH.push([items, items.slice(0, -1)])
  }
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  function createRepeatedCall(pairs: Pair[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = equalArray
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        const pair = pairs[i % PAIRS_COUNT]
        if (target(pair[0], pair[1])) {
          count++
        }
      }
      return count
    }
  }

  it('equalArray on equal arrays, arrays that differ in the last item, and arrays of different lengths', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(PAIRS_EQUAL),
        createRepeatedCall(PAIRS_DIFFERENT_LAST),
        createRepeatedCall(PAIRS_DIFFERENT_LENGTH),
      ],
    })
    console.log(
      '[test][equalArray] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [3366 +/- 155, 3402 +/- 177, 1359 +/- 77]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
