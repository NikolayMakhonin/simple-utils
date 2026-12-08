import { describe, it, expect } from 'vitest'
import { WeakOrMap } from './WeakOrMap'

describe('WeakOrMap', () => {
  it('base', () => {
    const map = new WeakOrMap<unknown, number>()
    const keys = [{}, () => {}, 'key', null, Symbol('key')]

    for (let i = 0; i < keys.length; i++) {
      expect(map.has(keys[i])).toBe(false)
      expect(map.get(keys[i])).toBeUndefined()
      expect(map.set(keys[i], i)).toBe(map)
      expect(map.has(keys[i])).toBe(true)
      expect(map.get(keys[i])).toBe(i)
    }

    for (let i = 0; i < keys.length; i++) {
      map.set(keys[i], keys.length + i)
      expect(map.get(keys[i])).toBe(keys.length + i)
    }

    for (let i = 0; i < keys.length; i++) {
      expect(map.delete(keys[i])).toBe(true)
      expect(map.has(keys[i])).toBe(false)
      expect(map.get(keys[i])).toBeUndefined()
      expect(map.delete(keys[i])).toBe(false)
    }
  })
})
