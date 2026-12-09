import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import {
  createUniquePseudoRandom,
  UNIQUE_PSEUDO_RANDOM_MAX_COUNT,
} from './createUniquePseudoRandom'

describe('createUniquePseudoRandom perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // Each creation gets another of the 16 largest counts, whose search of a step runs the most rounds per tried step
  const COUNTS_COUNT = 16
  const COUNTS = Array.from(
    { length: COUNTS_COUNT },
    (_, i) => UNIQUE_PSEUDO_RANDOM_MAX_COUNT - i,
  )
  // The count whose search of a step runs the most rounds, 330, among the multiples of 15 and the largest million counts
  const COUNT_SEARCH_LONGEST = 856419795

  it('the returned function and the creation of a function', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const create = createUniquePseudoRandom
    const random = createUniquePseudoRandom(UNIQUE_PSEUDO_RANDOM_MAX_COUNT, 0)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        // The calls of a function of the largest count, whose numbers callers take as unique values
        () => {
          let hash = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            hash ^= random()
          }
          return hash
        },
        () => {
          let hash = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            hash ^= create(COUNTS[i % COUNTS_COUNT], i)()
          }
          return hash
        },
        () => {
          let hash = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            hash ^= create(COUNT_SEARCH_LONGEST, i)()
          }
          return hash
        },
        // The default count and a random start, for callers that take the numbers as unique values
        () => {
          let hash = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            hash ^= create()()
          }
          return hash
        },
      ],
    })
    console.log(
      '[test][createUniquePseudoRandom] measured the returned function and the creation' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [693 +/- 140, 36753 +/- 6111, 276513 +/- 19683, 31617 +/- 5566]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 15200 +/- 0, 15200 +/- 0, 16800 +/- 0]
  })
})
