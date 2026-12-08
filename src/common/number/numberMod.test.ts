import { describe, it, expect } from 'vitest'
import { numberMod } from './numberMod'

describe('numberMod', () => {
  function test(value: number, mod: number, expected: number) {
    expect(numberMod(value, mod)).toBeCloseTo(expected, 10)
  }

  it('base', () => {
    test(-3, 1, 0)
    test(-2, 1, 0)
    test(-1, 1, 0)
    test(0, 1, 0)
    test(1, 1, 0)
    test(2, 1, 0)
    test(3, 1, 0)

    test(-3, 2, 1)
    test(-2, 2, 0)
    test(-1, 2, 1)
    test(0, 2, 0)
    test(1, 2, 1)
    test(2, 2, 0)
    test(3, 2, 1)

    test(-3, 3, 0)
    test(-2, 3, 1)
    test(-1, 3, 2)
    test(0, 3, 0)
    test(1, 3, 1)
    test(2, 3, 2)
    test(3, 3, 0)

    test(-3.1, 3, 2.9)
    test(-2.1, 3, 0.9)
    test(-1.1, 3, 1.9)
    test(0.1, 3, 0.1)
    test(1.1, 3, 1.1)
    test(2.1, 3, 2.1)
    test(3.1, 3, 0.1)
    test(-1, 2.5, 1.5)
  })

  it('a value in [0, mod) comes back as value % mod gives it, and zero comes back positive', () => {
    /* eslint-disable sonarjs/no-floating-point-equality -- the result must be exactly value % mod, because the bits
       that the old formula lost were the defect */
    expect(numberMod(0.1, 3)).toBe(0.1)
    expect(numberMod(2.5, 3)).toBe(2.5)
    expect(numberMod(1e-20, 1)).toBe(1e-20)
    /* eslint-enable sonarjs/no-floating-point-equality */
    expect(numberMod(0, 3)).toBe(0)
    expect(numberMod(-0, 3)).toBe(0)
    expect(numberMod(-3, 3)).toBe(0)
    // The sum -1e-20 + 1 rounds to 1, which a result never reaches
    expect(numberMod(-1e-20, 1)).toBe(0)
  })

  it('errors', () => {
    expect(() => numberMod(NaN, 3)).toThrow(
      '[numberMod] value (NaN) should be finite, and mod (3) a finite number > 0',
    )
    expect(() => numberMod(Infinity, 3)).toThrow('value (Infinity)')
    expect(() => numberMod(-Infinity, 3)).toThrow('value (-Infinity)')
    expect(() => numberMod(5, 0)).toThrow('mod (0)')
    expect(() => numberMod(5, -3)).toThrow('mod (-3)')
    expect(() => numberMod(5, NaN)).toThrow('mod (NaN)')
    expect(() => numberMod(5, Infinity)).toThrow('mod (Infinity)')
  })
})
