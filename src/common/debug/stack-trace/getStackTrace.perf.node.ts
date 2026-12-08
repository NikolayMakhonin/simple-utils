import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { getStackTrace } from './getStackTrace'

describe('getStackTrace perf', () => {
  it('getStackTrace from a function', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = getStackTrace
    // Vitest sets Error.prepareStackTrace to map every stack through its source maps, which a bundle does not run:
    // in a probe a call took 207019 cycles with it and 39245 without it
    const { prepareStackTrace } = Error
    Error.prepareStackTrace = undefined
    try {
      const result = calcPerformance({
        time: 5000,
        timeGc: 1000,
        funcs: [
          () => {},
          // A call creates an error with the stack of its frames, which lasts many steps of the counter, so each
          // measured function makes one call
          () => target(),
        ],
      })
      console.log(
        '[test][getStackTrace] measured a call from a function' +
          `\nresult:\n${inspect(result, { depth: null })}\n`,
      )
      // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval: [35423 +/- 7794]
      // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval: [6048 +/- 0]
    } finally {
      Error.prepareStackTrace = prepareStackTrace
    }
  })
})
