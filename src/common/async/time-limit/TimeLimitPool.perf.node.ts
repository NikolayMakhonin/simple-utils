import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { ClockMock } from 'src/common/time/clock'
import { TimeLimitPool } from './TimeLimitPool'

describe('TimeLimitPool perf', () => {
  // The function calcPerformanceAsync adds the time of an await to each measured function. Each measured function makes
  // many calls, beside which this await is short
  const CALLS_COUNT = 100

  it('a hold with its release, with a time to wait and without one, and poolRunWait', async () => {
    // The time of the mock passes at once, so the numbers hold no waiting
    const clock = new ClockMock()
    const pool = new TimeLimitPool({ pool: new Pool(1), time: 1, clock })
    const poolNoTime = new TimeLimitPool({ pool: new Pool(1), time: 0, clock })
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            pool.hold(1)
            const release = pool.release(1)
            clock.time.addValue(1)
            await release
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            poolNoTime.hold(1)
            await poolNoTime.release(1)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            await poolRunWait({ pool, count: 1, func: () => i })
            clock.time.addValue(1)
          }
        },
      ],
    })
    console.log(
      '[test][TimeLimitPool] measured a hold with its release, with a time to wait and without one, and poolRunWait' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [88641 +/- 3611, 64266 +/- 2747, 308217 +/- 3018]
    // gc.allocatedBytes.absoluteDiff: [143360 +/- 0, 98552 +/- 0, 473899 +/- 6724]
  })
})
