import { describe, it, expect } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { ClockMock } from 'src/common/time/clock'
import { TIMEOUT_MAXIMUM } from 'src/common/time/clock-time'
import { TimeLimitPool } from './TimeLimitPool'

describe('TimeLimitPool', () => {
  it('base', () => {
    const clock = new ClockMock()
    expect(new TimeLimitPool({ pool: new Pool(1), time: 0, clock }).time).toBe(
      0,
    )
    expect(
      new TimeLimitPool({ pool: new Pool(1), time: TIMEOUT_MAXIMUM, clock })
        .time,
    ).toBe(TIMEOUT_MAXIMUM)
  })

  it('errors', async () => {
    function testErrorTime(time: number) {
      expect(
        () =>
          new TimeLimitPool({
            pool: new Pool(1),
            time,
            clock: new ClockMock(),
          }),
      ).toThrow(
        `[TimeLimitPool][constructor] time (${time}) should be from 0 to ${TIMEOUT_MAXIMUM}`,
      )
    }

    testErrorTime(NaN)
    testErrorTime(-1)
    testErrorTime(Infinity)
    testErrorTime(TIMEOUT_MAXIMUM + 1)

    const pool = new Pool(1)
    const timeLimitPool = new TimeLimitPool({
      pool,
      time: 1000,
      clock: new ClockMock(),
    })
    timeLimitPool.hold(1)
    await expect(timeLimitPool.release(NaN)).rejects.toThrow(
      '[TimeLimitPool][release] count (NaN) should be an integer >= 0',
    )
    expect(pool.heldCount).toBe(1)
  })
})
