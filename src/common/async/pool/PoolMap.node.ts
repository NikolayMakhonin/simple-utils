import { describe, expect, it, vi } from 'vitest'
import { ClockMock } from 'src/common/time/clock'
import { collectGarbage } from 'src/node/test/gc/collectGarbage'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { TimeLimitPool } from '../time-limit/TimeLimitPool'
import { Pool, poolWait } from './Pool'
import { PoolMap } from './PoolMap'

describe('PoolMap', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./PoolMap.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(981)
  })

  // The tests hold and release through map.get alone, so that no variable of them refers to the pool of a key

  it('keeps the held slots of a key whose pool nobody refers to', async () => {
    const map = new PoolMap<unknown>({ commonPool: new Pool(10) })
    for (const key of ['a', {}]) {
      expect(map.get(key).hold(1)).toBe(true)
      await collectGarbage()
      expect(map.get(key).hold(1)).toBe(false)
      expect(map.get(key).release(1)).toBe(1)
      expect(map.get(key).hold(1)).toBe(true)
    }
  })

  it('keeps the held slots of the other keys, in whatever order the keys release', async () => {
    const keys = ['a', 'b', 'c']
    for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) {
      const map = new PoolMap<string>({ commonPool: new Pool(10) })
      keys.forEach(key => map.get(key).hold(1))
      for (let i = 0; i < order.length; i++) {
        void map.get(order[i]).release(1)
        await collectGarbage()
        const keysHeld = keys.filter(key => !map.get(key).canHold(1))
        expect(keysHeld).toEqual(keys.filter(key => order.indexOf(key) > i))
      }
    }
  })

  it('keeps the pool of a key until its slots have come back', async () => {
    const clock = new ClockMock()
    const createKeyPool = vi.fn(
      () => new TimeLimitPool({ pool: new Pool(1), time: 10, clock }),
    )
    const map = new PoolMap<string>({ commonPool: new Pool(10), createKeyPool })
    map.get('a').hold(1)
    void map.get('a').release(1)
    await collectGarbage()
    expect(map.get('a').hold(1)).toBe(false)
    clock.time.addValue(10)
    await collectGarbage()
    await collectGarbage()
    expect(map.get('a').hold(1)).toBe(true)
    expect(createKeyPool).toHaveBeenCalledTimes(2)
  })

  it('keeps the pool of a key for which a call waits', async () => {
    const map = new PoolMap<string>({ commonPool: new Pool(10) })
    map.get('a').hold(1)
    const wait = poolWait({ pool: map.get('a'), count: 1, hold: true })
    await collectGarbage()
    void map.get('a').release(1)
    await wait
    await collectGarbage()
    expect(map.get('a').hold(1)).toBe(false)
  })

  it('drops the pools of the keys that hold no slots and that nobody refers to', async () => {
    const createKeyPool = vi.fn(() => new Pool(2))
    const map = new PoolMap<string>({ commonPool: new Pool(10), createKeyPool })
    const keys = ['a', 'b', 'c']
    function use() {
      for (let i = 0; i < 2; i++) {
        keys.forEach(key => map.get(key).hold(1))
      }
      for (let i = 0; i < 2; i++) {
        keys.forEach(key => {
          void map.get(key).release(1)
        })
      }
    }

    use()
    expect(createKeyPool).toHaveBeenCalledTimes(3)
    await collectGarbage()
    use()
    expect(createKeyPool).toHaveBeenCalledTimes(6)
    const pool = map.get('a')
    await collectGarbage()
    expect(map.get('a')).toBe(pool)
    expect(createKeyPool).toHaveBeenCalledTimes(6)
  })
})
