import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { createPool } from './-test/createPool'
import { getPoolNumbers } from './-test/getPoolNumbers'
import { DependentPool } from './DependentPool'
import { type IPool } from './Pool'
import { PoolMult } from './PoolMult'
import { Pools } from './Pools'

describe('DependentPool', () => {
  /** Checks the numbers of a DependentPool, and that a hold of 0 to 4 slots does what canHold says, in pool alone */
  function test(
    pool: IPool,
    dependencies: IPool[],
    numbers: Pick<IPool, 'heldCountMax' | 'heldCount' | 'holdAvailable'>,
  ) {
    const dependent = new DependentPool(pool, ...dependencies)
    const { heldCount, releaseAvailable } = pool
    const heldCounts = dependencies.map(o => o.heldCount)
    for (let count = 0; count <= 4; count++) {
      expect(getPoolNumbers(dependent)).toEqual({
        ...numbers,
        releaseAvailable,
      })
      const canHold = numbers.heldCount === 0 || count <= numbers.holdAvailable
      expect(dependent.canHold(count)).toBe(canHold)
      expect(dependent.hold(count)).toBe(canHold)
      if (canHold) {
        expect(pool.releaseAvailable).toBe(releaseAvailable + count)
        expect(dependent.release(count)).toBe(count)
      }
      expect(pool.heldCount).toBe(heldCount)
      expect(dependencies.map(o => o.heldCount)).toEqual(heldCounts)
    }
  }

  it('counts the slots that the dependencies hold as held, and changes only its own pool', () => {
    for (let held = 0; held <= 4; held++) {
      for (let held1 = 0; held1 <= 4; held1++) {
        for (let held2 = 0; held2 <= 1; held2++) {
          const heldCount = held + held1 + held2
          test(
            createPool(3, held),
            [createPool(5, held1), createPool(1, held2)],
            {
              heldCountMax: 3,
              heldCount,
              holdAvailable: Math.max(0, 3 - heldCount),
            },
          )
        }
      }
    }
    test(createPool(3, 1), [], {
      heldCountMax: 3,
      heldCount: 1,
      holdAvailable: 2,
    })
  })

  it('hold does what canHold says also if its own pool has fewer or more free slots than heldCount tells', () => {
    for (let held = 0; held <= 2; held++) {
      const dependencies = [createPool(5, held)]
      // 7 slots of the inner pool are free, and 3 of them make one slot
      test(new PoolMult(createPool(12, 5), 3), dependencies, {
        heldCountMax: 4,
        heldCount: 2 + held,
        holdAvailable: 2 - held,
      })
      // The second pool has one free slot
      test(new Pools(createPool(2, 1), createPool(10, 9)), dependencies, {
        heldCountMax: 2,
        heldCount: 9 + held,
        holdAvailable: Math.max(0, 1 - held),
      })
    }
  })

  it('tick waits for the next release of its own pool or of a dependency', async () => {
    const list = [createPool(2, 0), createPool(2, 0), createPool(2, 0)]
    const pool = new DependentPool(list[0], list[1], list[2])
    expect(pool.tick()).toBeUndefined()
    for (const item of list) {
      item.hold(1)
      const tick = pool.tick()
      expect(tick).toBeInstanceOf(Promise)
      item.release(1)
      await tick
      expect(pool.tick()).toBeUndefined()
    }

    list[2].hold(1)
    const abortController = new AbortControllerFast()
    const tick = pool.tick(abortController.signal)
    abortController.abort('reason')
    await expect(tick).rejects.toBe('reason')
  })

  it('tick leaves one callback on the tick of its busy own pool, however often a dependency releases', async () => {
    const own = createPool(1, 1)
    const dependency = createPool(1, 0)
    const pool = new DependentPool(own, dependency)
    // Pool gives the same promise until its next release
    const then = vi.spyOn(own.tick()!, 'then')
    for (let i = 0; i < 3; i++) {
      dependency.hold(1)
      const tick = pool.tick()
      dependency.release(1)
      await tick
    }
    expect(then).toHaveBeenCalledTimes(1)
  })

  it('errors', () => {
    for (const held of [0, 1]) {
      const pool = new DependentPool(createPool(2, 0), createPool(1, held))
      for (const count of [-1, 0.5, NaN]) {
        const message = `count (${count}) should be an integer >= 0`
        expect(() => pool.canHold(count)).toThrow(message)
        expect(() => pool.hold(count)).toThrow(message)
        expect(() => pool.release(count)).toThrow(message)
      }
      expect(() => pool.release(1)).toThrow(
        '[Pool][release] count (1) > releaseAvailable (0)',
      )
    }
  })
})
