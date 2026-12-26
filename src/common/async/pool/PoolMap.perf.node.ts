import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { Pool, poolWait } from './Pool'
import { PoolMap } from './PoolMap'
import { poolRunWait } from './poolRunWait'

describe('PoolMap perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  it('get of a known key and of a new one, and a hold with its release', () => {
    const map = new PoolMap<string>({ commonPool: new Pool(10) })
    const pool = map.get('a')
    // One slot of the common pool stays held, because an empty pool would hold any count without a look at its free slots
    map.get('b').hold(1)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (map.get('a') === pool) {
              count++
            }
          }
          return count
        },
        () => {
          const mapNew = new PoolMap<number>({ commonPool: new Pool(10) })
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (mapNew.get(i) === pool) {
              count++
            }
          }
          return count
        },
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            pool.hold(1)
            sum += pool.release(1) as number
          }
          return sum
        },
      ],
    })
    console.log(
      '[test][PoolMap] measured get of a known key and of a new one, and a hold with its release' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [11484 +/- 1649, 157059 +/- 18927, 39437 +/- 791]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 61387 +/- 4590, 9600 +/- 0]
  })

  it('poolRunWait of one key, while calls wait for 10 other keys', async () => {
    const map = new PoolMap<string>({ commonPool: new Pool(100) })
    const pool = map.get('a')
    const poolsBusy = Array.from({ length: 10 }, (_, i) => map.get(`busy${i}`))
    const waits = poolsBusy.map(async poolBusy => {
      poolBusy.hold(1)
      await poolWait({ pool: poolBusy, count: 1 })
    })
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            await poolRunWait({ pool, count: 1, func: () => i })
          }
        },
      ],
    })
    poolsBusy.forEach(poolBusy => {
      void poolBusy.release(1)
    })
    await Promise.all(waits)
    console.log(
      '[test][PoolMap] measured poolRunWait of one key, while calls wait for 10 other keys' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for the second function, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [318775 +/- 21563]
    // gc.allocatedBytes.absoluteDiff: [358669 +/- 11995]
  })
})
