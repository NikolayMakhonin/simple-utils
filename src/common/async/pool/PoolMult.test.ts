import { describe, it, expect } from 'vitest'
import { Pool } from './Pool'
import { PoolMult } from './PoolMult'

describe('PoolMult', () => {
  it('errors', () => {
    const pool = new Pool(4)
    const poolMult = new PoolMult(pool, 2)
    poolMult.hold(1)
    expect(() => poolMult.canHold(0.5)).toThrow(
      '[PoolMult][canHold] count (0.5) should be an integer >= 0',
    )
    expect(() => poolMult.hold(0.5)).toThrow(
      '[PoolMult][hold] count (0.5) should be an integer >= 0',
    )
    expect(() => poolMult.release(0.5)).toThrow(
      '[PoolMult][release] count (0.5) should be an integer >= 0',
    )
    expect(pool.heldCount).toBe(2)
  })
})
