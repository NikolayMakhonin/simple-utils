import { describe, expect, it } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { Pools } from 'src/common/async/pool/Pools'
import { delay } from 'src/common/async/wait/delay'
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

  it('a slot whose release waits stays held, and cannot be released again', async () => {
    const clock = new ClockMock()
    const pool = new TimeLimitPool({ pool: new Pool(3), time: 10, clock })
    pool.hold(3)
    const releases = [pool.release(2)]
    expect(pool.heldCount).toBe(3)
    expect(pool.releaseAvailable).toBe(1)
    // The clock has not moved, so this error comes at once
    await expect(pool.release(2)).rejects.toThrow(
      '[TimeLimitPool][release] count (2) > releaseAvailable (1)',
    )
    releases.push(pool.release(2, true))
    expect(pool.releaseAvailable).toBe(0)

    clock.time.addValue(9)
    await delay(1)
    expect(pool.heldCount).toBe(3)
    clock.time.addValue(1)
    await expect(releases[0]).resolves.toBe(2)
    await expect(releases[1]).resolves.toBe(1)
    expect(pool.heldCount).toBe(0)
    expect(pool.releaseAvailable).toBe(0)
  })

  it('in Pools, a second release of the same slots takes no slots of other callers', async () => {
    const clock = new ClockMock()
    const commonPool = new Pool(10)
    commonPool.hold(5)
    const pools = new Pools(
      commonPool,
      new TimeLimitPool({ pool: new Pool(2), time: 10, clock }),
    )
    pools.hold(2)
    const release = pools.release(2)
    expect(() => pools.release(2)).toThrow(
      '[poolsRelease] count (2) > releaseAvailable (0)',
    )
    expect(commonPool.heldCount).toBe(5)
    clock.time.addValue(10)
    await expect(release).resolves.toBe(2)
  })

  it('a release of no slots does not wait', async () => {
    const pool = new TimeLimitPool({
      pool: new Pool(1),
      time: 10,
      // It never moves, so no wait for it ends
      clock: new ClockMock(),
    })
    await expect(pool.release(0)).resolves.toBe(0)
    await expect(pool.release(1, true)).resolves.toBe(0)
  })

  it('tick resolves when released slots are free again', async () => {
    const clock = new ClockMock()
    const pool = new TimeLimitPool({ pool: new Pool(1), time: 10, clock })
    expect(pool.tick()).toBeUndefined()
    pool.hold(1)
    const release = pool.release(1)
    const tick = pool.tick()
    expect(pool.canHold(1)).toBe(false)
    clock.time.addValue(10)
    await tick
    expect(pool.canHold(1)).toBe(true)
    await release
  })

  it('release with dontThrow gives back what is still held at the end of the time', async () => {
    const clock = new ClockMock()
    const innerPool = new Pool(3)
    const pool = new TimeLimitPool({ pool: innerPool, time: 10, clock })
    pool.hold(3)
    const releases = [pool.release(2, true), pool.release(1)]
    // Other code gives back two of these slots through the inner pool
    innerPool.release(2)
    clock.time.addValue(10)
    await expect(releases[0]).resolves.toBe(1)
    await expect(releases[1]).rejects.toThrow(
      '[Pool][release] count (1) > releaseAvailable (0)',
    )
  })

  it('without a time to wait, a release needs no timer', async () => {
    const clock = new ClockMock()
    const pool = new TimeLimitPool({ pool: new Pool(1), time: 0, clock })
    pool.hold(1)
    await expect(pool.release(1)).resolves.toBe(1)
    expect(pool.hold(1)).toBe(true)
  })

  it('waits by the real clock if none is given', async () => {
    const pool = new TimeLimitPool({ pool: new Pool(1), time: 30 })
    pool.hold(1)
    const timeStart = performance.now()
    await pool.release(1)
    // The exact time does not matter here
    expect(performance.now() - timeStart).toBeGreaterThan(20)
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
