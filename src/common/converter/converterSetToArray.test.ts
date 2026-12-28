import { describe, it, expect } from 'vitest'
import { converterSetToArray } from './converterSetToArray'

describe('converterSetToArray', () => {
  it('base', () => {
    expect(converterSetToArray.to(new Set())).toEqual([])
    expect(converterSetToArray.to(new Set(['b', 'a']))).toEqual(['b', 'a'])

    expect(converterSetToArray.from([])).toEqual(new Set())
    const set = converterSetToArray.from(['b', 'a', 'b'])
    expect(set).toBeInstanceOf(Set)
    expect(Array.from(set)).toEqual(['b', 'a'])
  })
})
