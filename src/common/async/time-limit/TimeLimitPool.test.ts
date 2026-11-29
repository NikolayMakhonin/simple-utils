import { describe, it, expect } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { ClockMock } from 'src/common/time/clock'
import { TimeLimitPool } from './TimeLimitPool'

describe('TimeLimitPool', () => {
  it('errors', async () => {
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
