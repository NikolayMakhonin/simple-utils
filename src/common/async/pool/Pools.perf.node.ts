import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { Pool } from './Pool'
import { Pools } from './Pools'

describe('Pools perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  // One slot of each pool stays held, because an empty pool would hold any count without a look at its free slots
  function createPool(size: number) {
    const pool = new Pool(size)
    pool.hold(1)
    return pool
  }

  it('a hold with its release, by a number and by a list, and a hold that fails', () => {
    const pools = new Pools(createPool(10), createPool(20))
    const poolsFull = new Pools(createPool(10), createPool(1))
    const counts = [1, 2]
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            pools.hold(1)
            sum += pools.release(1) as number
          }
          return sum
        },
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            pools.hold(counts)
            sum += (pools.release(counts) as number[])[0]
          }
          return sum
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (poolsFull.hold(1)) {
              count++
            }
          }
          return count
        },
      ],
    })
    console.log(
      '[test][Pools] measured a hold with its release, by a number and by a list, and a hold that fails' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [41529 +/- 4142, 53332 +/- 5613, 7542 +/- 862]
    // gc.allocatedBytes.absoluteDiff: [5600 +/- 0, 17600 +/- 0, 0 +/- 0]
  })

  it('tick, which ends by the release of one pool, while the other pool stays busy', async () => {
    const pool = createPool(10)
    const pools = new Pools(pool, createPool(1))
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            pool.hold(1)
            const tick = pools.tick()
            pool.release(1)
            await tick
          }
        },
      ],
    })
    console.log(
      '[test][Pools] measured tick, which ends by the release of one pool, while the other pool stays busy' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for the second function, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [75637 +/- 13067]
    // gc.allocatedBytes.absoluteDiff: [103360 +/- 0]
  })
})
