import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { DependentPool } from './DependentPool'
import { Pool } from './Pool'

describe('DependentPool perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  it('a hold with its release, and a hold that fails', () => {
    const dependency = new Pool(10)
    dependency.hold(1)
    const pool = new DependentPool(new Pool(10), dependency)
    const poolFull = new DependentPool(new Pool(1), dependency)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            pool.hold(1)
            sum += pool.release(1) as number
          }
          return sum
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (poolFull.hold(1)) {
              count++
            }
          }
          return count
        },
      ],
    })
    console.log(
      '[test][DependentPool] measured a hold with its release, and a hold that fails' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [10161 +/- 1074, 4338 +/- 457]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 0 +/- 0]
  })

  it('tick, which ends by the release of a dependency, while its own pool stays busy', async () => {
    const own = new Pool(1)
    own.hold(1)
    const dependency = new Pool(10)
    const pool = new DependentPool(own, dependency)
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            dependency.hold(1)
            const tick = pool.tick()
            dependency.release(1)
            await tick
          }
        },
      ],
    })
    console.log(
      '[test][DependentPool] measured tick, which ends by the release of a dependency, while its own pool stays busy' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for the second function, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [64684 +/- 5463]
    // gc.allocatedBytes.absoluteDiff: [100160 +/- 6885]
  })
})
