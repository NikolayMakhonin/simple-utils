import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { ClockMock } from 'src/common/time/clock'
import { TimeLimitPool } from '../time-limit/TimeLimitPool'
import { createPool } from './-test/createPool'
import { getPoolNumbers } from './-test/getPoolNumbers'
import { Pool } from './Pool'
import { PoolMult } from './PoolMult'

describe('PoolMult', () => {
  it('a slot of it is multiplier slots of its pool', () => {
    /** Checks the numbers, and that a hold of 0 to 4 slots does what canHold says */
    function test(
      size: number,
      multiplier: number,
      held: number,
      numbers: ReturnType<typeof getPoolNumbers>,
    ) {
      const pool = createPool(size, held)
      const poolMult = new PoolMult(pool, multiplier)
      for (let count = 0; count <= 4; count++) {
        expect(getPoolNumbers(poolMult)).toEqual(numbers)
        const canHold =
          numbers.heldCount === 0 || count <= numbers.holdAvailable
        expect(poolMult.canHold(count)).toBe(canHold)
        expect(poolMult.hold(count)).toBe(canHold)
        if (canHold) {
          expect(pool.heldCount).toBe(held + count * multiplier)
          expect(poolMult.release(count)).toBe(count)
        }
        expect(pool.heldCount).toBe(held)
      }
    }

    test(9, 3, 0, {
      heldCountMax: 3,
      heldCount: 0,
      holdAvailable: 3,
      releaseAvailable: 0,
    })
    // One slot of the inner pool is too few for a slot
    test(10, 3, 0, {
      heldCountMax: 3,
      heldCount: 0,
      holdAvailable: 3,
      releaseAvailable: 0,
    })
    // Others hold a part of a slot
    test(10, 3, 1, {
      heldCountMax: 3,
      heldCount: 1,
      holdAvailable: 3,
      releaseAvailable: 0,
    })
    test(10, 3, 2, {
      heldCountMax: 3,
      heldCount: 1,
      holdAvailable: 2,
      releaseAvailable: 0,
    })
    test(10, 3, 3, {
      heldCountMax: 3,
      heldCount: 1,
      holdAvailable: 2,
      releaseAvailable: 1,
    })
    test(10, 3, 9, {
      heldCountMax: 3,
      heldCount: 3,
      holdAvailable: 0,
      releaseAvailable: 3,
    })
    test(10, 3, 10, {
      heldCountMax: 3,
      heldCount: 4,
      holdAvailable: 0,
      releaseAvailable: 3,
    })
    test(5, 1, 2, {
      heldCountMax: 5,
      heldCount: 2,
      holdAvailable: 3,
      releaseAvailable: 2,
    })
    // An empty pool can hold any count
    test(2, 3, 0, {
      heldCountMax: 0,
      heldCount: 0,
      holdAvailable: 0,
      releaseAvailable: 0,
    })
    test(2, 3, 3, {
      heldCountMax: 0,
      heldCount: 1,
      holdAvailable: 0,
      releaseAvailable: 1,
    })
    test(0, 3, 0, {
      heldCountMax: 0,
      heldCount: 0,
      holdAvailable: 0,
      releaseAvailable: 0,
    })
  })

  it('release of more slots than are held', () => {
    const pool = createPool(10, 7)
    const poolMult = new PoolMult(pool, 3)
    expect(() => poolMult.release(3)).toThrow(
      '[PoolMult][release] count (3) > releaseAvailable (2)',
    )
    expect(pool.heldCount).toBe(7)
    expect(poolMult.release(3, true)).toBe(2)
    expect(pool.heldCount).toBe(1)
    expect(poolMult.release(3, true)).toBe(0)
    expect(pool.heldCount).toBe(1)
  })

  it('release waits for a pool that gives its slots back later, but not if it releases nothing', async () => {
    const clock = new ClockMock()
    const pool = createPool(6, 6)
    const poolMult = new PoolMult(
      new TimeLimitPool({ pool, time: 10, clock }),
      3,
    )
    expect(poolMult.release(0)).toBe(0)
    // Both calls see two held slots, and the second one finds only one left at the end of the time
    const releases = [poolMult.release(1, true), poolMult.release(2, true)]
    expect(pool.heldCount).toBe(6)
    clock.time.addValue(10)
    await expect(releases[0]).resolves.toBe(1)
    await releases[1]
    expect(pool.heldCount).toBe(0)
  })

  it('waits in the queue and for the tick of its pool', async () => {
    const pool = new Pool(3)
    const poolMult = new PoolMult(pool, 3)
    expect(poolMult.priorityQueue).toBe(pool.priorityQueue)
    expect(poolMult.tick()).toBeUndefined()
    poolMult.hold(1)
    const abortController = new AbortControllerFast()
    const ticks = [poolMult.tick(), poolMult.tick(abortController.signal)]
    abortController.abort('reason')
    await expect(ticks[1]).rejects.toBe('reason')
    pool.release(1)
    await ticks[0]
  })

  it('errors', () => {
    for (const multiplier of [-1, 0, 0.5, NaN, Infinity]) {
      expect(() => new PoolMult(new Pool(1), multiplier)).toThrow(
        `[PoolMult][constructor] multiplier (${multiplier}) should be an integer > 0`,
      )
    }
    const pool = createPool(4, 2)
    const poolMult = new PoolMult(pool, 2)
    // With this multiplier, 0.5 slots would be one slot of the inner pool
    for (const count of [-1, 0.5, NaN]) {
      const message = `count (${count}) should be an integer >= 0`
      expect(() => poolMult.canHold(count)).toThrow(
        `[PoolMult][canHold] ${message}`,
      )
      expect(() => poolMult.hold(count)).toThrow(`[PoolMult][hold] ${message}`)
      for (const dontThrow of [false, true]) {
        expect(() => poolMult.release(count, dontThrow)).toThrow(
          `[PoolMult][release] ${message}`,
        )
      }
    }
    expect(pool.heldCount).toBe(2)
  })
})
