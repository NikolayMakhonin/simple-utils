import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { ClockMock } from 'src/common/time/clock'
import { TimeLimitPool } from '../time-limit/TimeLimitPool'
import { delay } from '../wait/delay'
import { createPool } from './-test/createPool'
import { getPoolNumbers } from './-test/getPoolNumbers'
import { Pool } from './Pool'
import {
  Pools,
  poolsCanHold,
  poolsHold,
  poolsRelease,
  poolsTick,
} from './Pools'

describe('Pools', () => {
  it('a slot of it is a slot of each pool', () => {
    /** Checks the numbers, and that a hold of 0 to 4 slots does what canHold says */
    function test(held1: number, held2: number) {
      const list = [createPool(2, held1), createPool(3, held2)]
      const pools = new Pools(...list)
      for (let count = 0; count <= 4; count++) {
        expect(getPoolNumbers(pools)).toEqual({
          heldCountMax: 2,
          heldCount: Math.max(held1, held2),
          holdAvailable: Math.min(Math.max(0, 2 - held1), 3 - held2),
          releaseAvailable: Math.min(held1, held2),
        })
        const canHold = list.every(o => o.canHold(count))
        expect(pools.canHold(count)).toBe(canHold)
        expect(pools.hold(count)).toBe(canHold)
        if (canHold) {
          expect(list.map(o => o.heldCount)).toEqual([
            held1 + count,
            held2 + count,
          ])
          expect(pools.release(count)).toBe(count)
        }
        expect(list.map(o => o.heldCount)).toEqual([held1, held2])
      }
    }

    for (let held1 = 0; held1 <= 3; held1++) {
      for (let held2 = 0; held2 <= 3; held2++) {
        test(held1, held2)
      }
    }
  })

  it('a list has a count for each pool', () => {
    const list = [createPool(2, 1), createPool(3, 1)]
    const pools = new Pools(...list)
    function test(counts: number[], canHold: boolean) {
      expect(pools.canHold(counts)).toBe(canHold)
      expect(pools.hold(counts)).toBe(canHold)
      if (canHold) {
        expect(list.map(o => o.heldCount)).toEqual(counts.map(o => o + 1))
        expect(pools.release(counts)).toEqual(counts)
      }
      expect(list.map(o => o.heldCount)).toEqual([1, 1])
    }

    test([0, 0], true)
    test([1, 2], true)
    test([0, 2], true)
    test([1, 0], true)
    test([2, 0], false)
    test([0, 3], false)
  })

  it('release of more slots than the pools hold', () => {
    const list = [createPool(4, 2), createPool(4, 3)]
    const pools = new Pools(...list)
    function test(
      count: number | number[],
      error: string,
      released: number | number[],
      heldCounts: number[],
    ) {
      expect(() => pools.release(count as number[])).toThrow(error)
      expect(list.map(o => o.heldCount)).toEqual([2, 3])
      const countPassed = structuredClone(count)
      expect(pools.release(count as number[], true)).toEqual(released)
      // The list of the caller stays as it was
      expect(count).toEqual(countPassed)
      expect(list.map(o => o.heldCount)).toEqual(heldCounts)
      list.forEach((o, i) => {
        o.hold([2, 3][i] - o.heldCount)
      })
    }

    test(3, '[poolsRelease] count (3) > releaseAvailable (2)', 2, [0, 1])
    test(
      [3, 1],
      '[poolsRelease] count[0] (3) > releaseAvailable (2)',
      [2, 1],
      [0, 2],
    )
    test(
      [1, 4],
      '[poolsRelease] count[1] (4) > releaseAvailable (3)',
      [1, 3],
      [1, 0],
    )
  })

  it('release waits for the pools that give their slots back later', async () => {
    const clock = new ClockMock()
    const pool = createPool(2, 2)
    const poolLater = createPool(2, 2)
    const pools = new Pools(
      pool,
      new TimeLimitPool({ pool: poolLater, time: 10, clock }),
    )
    const releases = [pools.release(1), pools.release([1, 1])]
    expect(pool.heldCount).toBe(0)
    expect(poolLater.heldCount).toBe(2)
    clock.time.addValue(10)
    await expect(releases[0]).resolves.toBe(1)
    await expect(releases[1]).resolves.toEqual([1, 1])
    expect(poolLater.heldCount).toBe(0)
  })

  it('release does not wait for a pool from which it releases nothing', () => {
    const pool = createPool(2, 1)
    const pools = new Pools(
      pool,
      // Its clock never moves, so a release of it would never end
      new TimeLimitPool({
        pool: createPool(2, 1),
        time: 10,
        clock: new ClockMock(),
      }),
    )
    expect(pools.release([1, 0])).toEqual([1, 0])
    expect(pools.release(0)).toBe(0)
    expect(pool.heldCount).toBe(0)
  })

  it('tick waits for the next release of any pool', async () => {
    const list = [createPool(2, 0), createPool(2, 0), createPool(2, 0)]
    const pools = new Pools(...list)
    expect(pools.tick()).toBeUndefined()
    list[0].hold(1)
    list[2].hold(1)
    for (const index of [0, 2]) {
      let isResolved = false
      const tick = Promise.resolve(pools.tick()).then(() => {
        isResolved = true
      })
      list[1].release(0)
      await delay(1)
      expect(isResolved).toBe(false)
      list[index].release(1)
      await tick
    }
    expect(pools.tick()).toBeUndefined()
  })

  it('tick leaves one callback on the tick of a busy pool, however often the other pools release', async () => {
    const poolBusy = createPool(1, 1)
    const pool = createPool(1, 0)
    const pools = new Pools(poolBusy, pool)
    // Pool gives the same promise until its next release
    const then = vi.spyOn(poolBusy.tick()!, 'then')
    for (let i = 0; i < 3; i++) {
      pool.hold(1)
      const ticks = [pools.tick(), pools.tick()]
      pool.release(1)
      await ticks[0]
      await ticks[1]
    }
    expect(then).toHaveBeenCalledTimes(1)
    // This callback serves the later calls too
    const tick = pools.tick()
    poolBusy.release(1)
    await tick
  })

  it('tick rejects when the signal aborts, and leaves no subscription', async () => {
    const list = [createPool(1, 1), createPool(1, 1)]
    const pools = new Pools(...list)
    const abortController = new AbortControllerFast()
    const tick = pools.tick(abortController.signal)
    abortController.abort('reason')
    await expect(tick).rejects.toBe('reason')

    const abortSignal = new AbortSignalMock()
    const tickReleased = pools.tick(abortSignal)
    expect(abortSignal.subscriptionCount).toBe(1)
    list[0].release(1)
    await tickReleased
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('tick rejects when the tick of a pool rejects', async () => {
    const error = new Error('tick')
    // Both errors come at the same moment, so the second one finds the tick of pools ended already
    const poolsError = [createPool(1, 1), createPool(1, 1)]
    poolsError.forEach(pool => {
      vi.spyOn(pool, 'tick').mockRejectedValue(error)
    })
    const pools = new Pools(createPool(1, 1), ...poolsError)
    await expect(pools.tick()).rejects.toBe(error)
    // The next call asks the pools again
    await expect(pools.tick()).rejects.toBe(error)
  })

  it('poolsTick waits as the method tick does', async () => {
    const list = [createPool(1, 0), createPool(1, 0)]
    expect(poolsTick(list)).toBeUndefined()
    list[0].hold(1)
    list[1].hold(1)
    const abortController = new AbortControllerFast()
    const ticks = [poolsTick(list), poolsTick(list, abortController.signal)]
    abortController.abort('reason')
    await expect(ticks[1]).rejects.toBe('reason')
    list[1].release(1)
    await ticks[0]
  })

  it('the functions poolsHold, poolsRelease, etc take an empty list of pools as no limit', () => {
    expect(poolsCanHold([], 1)).toBe(true)
    expect(poolsHold([], 1)).toBe(true)
    expect(poolsTick([])).toBeUndefined()
    expect(poolsRelease([], 1)).toBe(1)
    expect(poolsHold([], [])).toBe(true)
    expect(poolsRelease([], [])).toEqual([])
  })

  it('each instance has a priority queue of its own', () => {
    const pool = new Pool(1)
    const pools = new Pools(pool)
    expect(pools.priorityQueue).toBe(pools.priorityQueue)
    expect(pools.priorityQueue).not.toBe(pool.priorityQueue)
  })

  it('errors', () => {
    expect(() => new Pools()).toThrow(
      '[Pools][constructor] pools should not be empty',
    )
    const list = [createPool(2, 2), createPool(2, 2)]
    const pools = new Pools(...list)
    for (const count of [-1, 0.5, NaN]) {
      expect(() => pools.canHold(count)).toThrow(
        `count (${count}) should be an integer >= 0`,
      )
      expect(() => pools.hold(count)).toThrow(
        `count (${count}) should be an integer >= 0`,
      )
      for (const dontThrow of [false, true]) {
        expect(() => pools.release(count, dontThrow)).toThrow(
          `count (${count}) should be an integer >= 0`,
        )
        // The wrong count comes after a right one, and yet nothing is released
        expect(() => pools.release([1, count], dontThrow)).toThrow(
          `count (${count}) should be an integer >= 0`,
        )
      }
    }
    for (const counts of [[], [1], [1, 1, 1]]) {
      const message = `count.length (${counts.length}) !== pools.length (2)`
      expect(() => pools.canHold(counts)).toThrow(`[poolsCanHold] ${message}`)
      expect(() => pools.hold(counts)).toThrow(`[poolsCanHold] ${message}`)
      expect(() => pools.release(counts)).toThrow(`[poolsRelease] ${message}`)
    }
    expect(list.map(o => o.heldCount)).toEqual([2, 2])

    const pool = new Pool(1)
    expect(() => new Pools(pool, pool).hold(1)).toThrow(
      '[poolsHold] hold failed after canHold succeeded',
    )
  })
})
