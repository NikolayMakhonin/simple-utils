import { describe, it, expect } from 'vitest'
import { WeakOrSet } from './WeakOrSet'

describe('WeakOrSet', () => {
  it('base', () => {
    const set = new WeakOrSet<unknown>()
    const values = [{}, () => {}, 'value', null, Symbol('value')]

    for (let i = 0; i < values.length; i++) {
      expect(set.has(values[i])).toBe(false)
      expect(set.add(values[i])).toBe(set)
      expect(set.has(values[i])).toBe(true)
    }

    for (let i = 0; i < values.length; i++) {
      expect(set.delete(values[i])).toBe(true)
      expect(set.has(values[i])).toBe(false)
      expect(set.delete(values[i])).toBe(false)
    }
  })
})
