import { describe, it, expect } from 'vitest'
import { WeakOrMapFull } from './WeakOrMapFull'

describe('WeakOrMapFull', () => {
  it('base', () => {
    const keys = [{}, 'key']
    const values = [{}, () => {}, 'value', null, undefined, {}]

    for (let i = 0; i < keys.length; i++) {
      const map = new WeakOrMapFull<unknown, unknown>()
      expect(map.has(keys[i])).toBe(false)
      expect(map.get(keys[i])).toBeUndefined()

      for (let j = 0; j < values.length; j++) {
        expect(map.set(keys[i], values[j])).toBe(map)
        expect(map.has(keys[i])).toBe(true)
        expect(map.get(keys[i])).toBe(values[j])
      }

      expect(map.delete(keys[i])).toBe(true)
      expect(map.has(keys[i])).toBe(false)
      expect(map.get(keys[i])).toBeUndefined()
      expect(map.delete(keys[i])).toBe(false)

      map.set(keys[i], 'value')
      expect(map.delete(keys[i])).toBe(true)
      expect(map.has(keys[i])).toBe(false)
      expect(map.delete(keys[i])).toBe(false)
    }
  })
})
