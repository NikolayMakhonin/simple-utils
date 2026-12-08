import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { ManualPromise } from './ManualPromise'

describe('ManualPromise perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  it('new ManualPromise with resolve', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the class directly
    const Target = ManualPromise
    // The callers keep each ManualPromise until they await its promise
    const manualPromises: ManualPromise<number>[] = []
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const manualPromise = new Target<number>()
            manualPromise.resolve(i)
            manualPromises[i] = manualPromise
          }
          return manualPromises
        },
      ],
    })
    console.log(
      '[test][ManualPromise] measured new ManualPromise with resolve' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval: [5905 +/- 138]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval: [26400 +/- 0]
  })
})
