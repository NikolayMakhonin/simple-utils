import { describe, it, expect } from 'vitest'
import { max, min, minMax } from './minMax'

describe('minMax', () => {
  function test(
    value: number | null | undefined,
    min: number | null | undefined,
    max: number | null | undefined,
    expected: number | null | undefined,
  ) {
    expect(minMax(value, min, max)).toBe(expected)
  }

  it('base', () => {
    test(null, null, null, null)
    test(undefined, undefined, undefined, undefined)
    test(5, null, null, 5)

    test(-5, 0, null, 0)
    test(0, 0, null, 0)
    test(5, 0, null, 5)
    test(null, 0, null, 0)

    test(5, null, 10, 5)
    test(10, null, 10, 10)
    test(15, null, 10, 10)
    test(null, null, 10, 10)

    test(-5, 0, 10, 0)
    test(0, 0, 10, 0)
    test(5, 0, 10, 5)
    test(10, 0, 10, 10)
    test(15, 0, 10, 10)
    test(-0.5, -1, 1, -0.5)
    test(5, 10, 10, 10)
    test(5, -Infinity, Infinity, 5)
  })

  it('errors', () => {
    expect(() => minMax(NaN, 0, 10)).toThrow(
      '[minMax] value (NaN), min (0), and max (10) should not be NaN',
    )
    expect(() => minMax(5, NaN, 10)).toThrow('min (NaN)')
    expect(() => minMax(5, 0, NaN)).toThrow('max (NaN)')
    expect(() => minMax(null, NaN, null)).toThrow('min (NaN)')
    expect(() => minMax(5, 10, 0)).toThrow(
      '[minMax] min (10) should be <= max (0)',
    )
    expect(() => minMax(null, 0, -1)).toThrow('min (0) should be <= max (-1)')
  })
})

describe('min', () => {
  it('base', () => {
    expect(min(null, null)).toBe(null)
    expect(min(undefined, 5)).toBe(5)
    expect(min(5, null)).toBe(5)
    expect(min(5, 3)).toBe(3)
    expect(min(-Infinity, 3)).toBe(-Infinity)
  })

  it('errors', () => {
    expect(() => min(NaN, 5)).toThrow(
      '[min] a (NaN) and b (5) should not be NaN',
    )
    expect(() => min(5, NaN)).toThrow('b (NaN)')
    expect(() => min(NaN, null)).toThrow('a (NaN)')
    expect(() => min(null, NaN)).toThrow('b (NaN)')
  })
})

describe('max', () => {
  it('base', () => {
    expect(max(null, null)).toBe(null)
    expect(max(undefined, 5)).toBe(5)
    expect(max(5, null)).toBe(5)
    expect(max(5, 3)).toBe(5)
    expect(max(Infinity, 3)).toBe(Infinity)
  })

  it('errors', () => {
    expect(() => max(NaN, 5)).toThrow(
      '[max] a (NaN) and b (5) should not be NaN',
    )
    expect(() => max(5, NaN)).toThrow('b (NaN)')
    expect(() => max(NaN, null)).toThrow('a (NaN)')
    expect(() => max(null, NaN)).toThrow('b (NaN)')
  })
})
