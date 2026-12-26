import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { ClockMock } from 'src/common/time/clock'
import { TimeLimitPool } from '../time-limit/TimeLimitPool'
import { delay } from '../wait/delay'
import { getPoolNumbers } from './-test/getPoolNumbers'
import { Pool } from './Pool'
import { PoolMap } from './PoolMap'
import { poolRunWait } from './poolRunWait'

describe('PoolMap', () => {
  it('a key can hold what both its own pool and the common pool leave free', () => {
    const commonPool = new Pool(3)
    const map = new PoolMap<string>({
      commonPool,
      createKeyPool: () => new Pool(2),
    })
    const pools = [map.get('a'), map.get('b')]
    expect(getPoolNumbers(pools[0])).toEqual({
      heldCountMax: 2,
      heldCount: 0,
      holdAvailable: 2,
      releaseAvailable: 0,
    })
    expect(pools[0].hold(2)).toBe(true)
    expect(commonPool.heldCount).toBe(2)
    // The pool of the first key is full, and the common pool has one free slot
    expect(pools[0].hold(1)).toBe(false)
    expect(pools[1].canHold(2)).toBe(false)
    expect(pools[1].hold(1)).toBe(true)
    expect(commonPool.heldCount).toBe(3)
    expect(pools[1].hold(1)).toBe(false)

    expect(() => pools[1].release(2)).toThrow(
      '[poolsRelease] count (2) > releaseAvailable (1)',
    )
    expect(pools[1].release(2, true)).toBe(1)
    expect(pools[0].release(2)).toBe(2)
    expect(commonPool.heldCount).toBe(0)
    expect(pools[0].hold(2)).toBe(true)
  })

  it('gives one pool for each key, by default with one slot', () => {
    const createKeyPool = vi.fn(() => new Pool(1))
    const keys = ['a', 1, NaN, null, undefined, {}, {}]
    for (const map of [
      new PoolMap<unknown>({ commonPool: new Pool(10) }),
      new PoolMap<unknown>({ commonPool: new Pool(10), createKeyPool }),
    ]) {
      const pools = keys.map(key => map.get(key))
      expect(new Set(pools).size).toBe(keys.length)
      pools.forEach((pool, i) => {
        expect(map.get(keys[i])).toBe(pool)
        expect(pool.hold(1)).toBe(true)
        expect(pool.hold(1)).toBe(false)
      })
    }
    expect(createKeyPool.mock.calls).toEqual(keys.map(key => [key]))
  })

  it('a hold of the map holds all keys', async () => {
    const commonPool = new Pool(3)
    const map = new PoolMap<string>({ commonPool })
    const pool = map.get('a')
    expect(map.priorityQueue).toBe(commonPool.priorityQueue)
    const numbers = {
      heldCountMax: 1,
      heldCount: 0,
      holdAvailable: 1,
      releaseAvailable: 0,
    }
    expect(getPoolNumbers(map)).toEqual(numbers)
    expect(map.tick()).toBeUndefined()

    pool.hold(1)
    expect(map.hold(1)).toBe(false)
    const tick = map.tick()
    void pool.release(1)
    await tick

    expect(map.hold(1)).toBe(true)
    expect(commonPool.heldCount).toBe(3)
    expect(pool.canHold(1)).toBe(false)
    expect(map.get('b').hold(1)).toBe(false)
    expect(map.release(1)).toBe(1)
    expect(getPoolNumbers(map)).toEqual(numbers)
    expect(pool.canHold(1)).toBe(true)
  })

  it('with a common pool without slots, one key holds at a time', () => {
    const map = new PoolMap<string>({ commonPool: new Pool(0) })
    const pools = [map.get('a'), map.get('b')]
    expect(pools[0].hold(1)).toBe(true)
    expect(pools[1].hold(1)).toBe(false)
    expect(map.hold(1)).toBe(false)
    void pools[0].release(1)
    expect(map.hold(1)).toBe(true)
    expect(pools[1].hold(1)).toBe(false)
  })

  it('tick of a key without a free slot waits for a release of this key alone', async () => {
    const map = new PoolMap<string>({ commonPool: new Pool(10) })
    const pools = [map.get('a'), map.get('b')]
    pools[0].hold(1)
    pools[1].hold(1)
    const abortController = new AbortControllerFast()
    const onTick = vi.fn()
    const tick = Promise.resolve(pools[0].tick()).then(onTick)
    const tickAborted = pools[0].tick(abortController.signal)
    void pools[1].release(1)
    await delay(1)
    expect(onTick).not.toHaveBeenCalled()
    abortController.abort('reason')
    await expect(tickAborted).rejects.toBe('reason')
    void pools[0].release(1)
    await tick
  })

  it('tick of a key with a free slot waits for a release of any key', async () => {
    const map = new PoolMap<string>({
      commonPool: new Pool(2),
      createKeyPool: () => new Pool(2),
    })
    const pools = [map.get('a'), map.get('b')]
    pools[0].hold(1)
    pools[1].hold(1)
    // The key has a free slot, and the common pool has none
    expect(pools[0].canHold(1)).toBe(false)
    const abortController = new AbortControllerFast()
    const ticks = [pools[0].tick(), pools[0].tick(abortController.signal)]
    abortController.abort('reason')
    await expect(ticks[1]).rejects.toBe('reason')
    void pools[1].release(1)
    await ticks[0]
    expect(pools[0].canHold(1)).toBe(true)
  })

  it('a key whose slots come back later stays held until then', async () => {
    const clock = new ClockMock()
    const commonPool = new Pool(3)
    const map = new PoolMap<string>({
      commonPool,
      createKeyPool: () =>
        new TimeLimitPool({ pool: new Pool(2), time: 10, clock }),
    })
    const pool = map.get('a')
    pool.hold(2)
    const release = pool.release(2)
    expect(commonPool.heldCount).toBe(0)
    expect(pool.hold(1)).toBe(false)
    clock.time.addValue(10)
    await expect(release).resolves.toBe(2)
    expect(pool.hold(1)).toBe(true)
  })

  it('the calls for one key run one after another, and beside those for other keys', async () => {
    const map = new PoolMap<string>({ commonPool: new Pool(10) })
    const log: string[] = []
    async function run(key: string, name: string) {
      await poolRunWait({
        pool: map.get(key),
        count: 1,
        func: async () => {
          log.push(`${name} starts`)
          await delay(10)
          log.push(`${name} ends`)
        },
      })
    }

    await Promise.all([run('a', 'a1'), run('a', 'a2'), run('b', 'b1')])
    expect(log.filter(o => o.startsWith('a'))).toEqual([
      'a1 starts',
      'a1 ends',
      'a2 starts',
      'a2 ends',
    ])
    expect(log.slice(0, 2)).toEqual(['a1 starts', 'b1 starts'])
  })
})
