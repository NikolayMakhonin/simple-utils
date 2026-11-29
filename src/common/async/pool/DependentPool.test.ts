import { describe, it, expect } from 'vitest'
import { Pool } from './Pool'
import { DependentPool } from './DependentPool'

describe('DependentPool', () => {
  it('errors', () => {
    const dependency = new Pool(1)
    dependency.hold(1)
    const pool = new DependentPool(new Pool(2), dependency)
    expect(() => pool.canHold(NaN)).toThrow(
      '[DependentPool][canHold] count (NaN) should be an integer >= 0',
    )
    expect(() => pool.hold(NaN)).toThrow(
      '[DependentPool][canHold] count (NaN) should be an integer >= 0',
    )
  })
})
