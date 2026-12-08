import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { createUniquePseudoRandom } from './createUniquePseudoRandom'

describe('createUniquePseudoRandom perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // Each creation gets another count, as callers create a sequence for the size of their own data
  const COUNTS_COUNT = 16
  const COUNTS = Array.from({ length: COUNTS_COUNT }, (_, i) => 1000 + i * 37)
  // The callers use each number as an index of their data
  const ITEMS = new Uint8Array(2000).fill(1)

  it('the returned function and the creation of a function', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const create = createUniquePseudoRandom
    const random = createUniquePseudoRandom(1000, 0)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            count += ITEMS[random()]
          }
          return count
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            count += ITEMS[create(COUNTS[i % COUNTS_COUNT], i)()]
          }
          return count
        },
      ],
    })
    console.log(
      '[test][createUniquePseudoRandom] measured the returned function and the creation' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [837 +/- 0, 2424 +/- 41]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 15200 +/- 0]
  })
})
