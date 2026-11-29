import { describe, it, expect } from 'vitest'
import { Pool } from './Pool'

describe('Pool', () => {
  it('errors', () => {
    const pool = new Pool(2)
    pool.hold(1)
    expect(() => pool.canHold(NaN)).toThrow(
      '[Pool][canHold] count (NaN) should be an integer >= 0',
    )
    expect(() => pool.hold(NaN)).toThrow(
      '[Pool][hold] count (NaN) should be an integer >= 0',
    )
    expect(() => pool.release(NaN)).toThrow(
      '[Pool][release] count (NaN) should be an integer >= 0',
    )
    expect(() => pool.release(NaN, true)).toThrow(
      '[Pool][release] count (NaN) should be an integer >= 0',
    )
    expect(pool.heldCount).toBe(1)
  })
})
