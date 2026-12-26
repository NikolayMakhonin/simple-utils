import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { Pool } from './Pool'
import { PoolMult } from './PoolMult'

describe('PoolMult perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('a hold with its release, and a hold that fails', () => {
    // One slot stays held, because an empty pool would hold any count without a look at its free slots
    const poolMult = new PoolMult(new Pool(20), 3)
    poolMult.hold(1)
    const poolMultFull = new PoolMult(new Pool(5), 3)
    poolMultFull.hold(1)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            poolMult.hold(1)
            sum += poolMult.release(1) as number
          }
          return sum
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (poolMultFull.hold(1)) {
              count++
            }
          }
          return count
        },
      ],
    })
    console.log(
      '[test][PoolMult] measured a hold with its release, and a hold that fails' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [20497 +/- 1685, 6624 +/- 503]
    // gc.allocatedBytes.absoluteDiff: [4000 +/- 0, 0 +/- 0]
  })
})
