import { describe, it, expect } from 'vitest'
import { numberMod } from './numberMod'

describe('numberMod', () => {
  function numberEquals(o1: number, o2: number, epsilon = 1e-10) {
    return Math.abs(o1 - o2) < epsilon
  }

  function assertNumberEquals(o1: number, o2: number, epsilon = 1e-10) {
    if (!numberEquals(o1, o2, epsilon)) {
      expect(o1).toBe(o2)
    }
  }

  it('base', () => {
    assertNumberEquals(numberMod(-3, 1), 0)
    assertNumberEquals(numberMod(-2, 1), 0)
    assertNumberEquals(numberMod(-1, 1), 0)
    assertNumberEquals(numberMod(0, 1), 0)
    assertNumberEquals(numberMod(1, 1), 0)
    assertNumberEquals(numberMod(2, 1), 0)
    assertNumberEquals(numberMod(3, 1), 0)

    assertNumberEquals(numberMod(-3, 2), 1)
    assertNumberEquals(numberMod(-2, 2), 0)
    assertNumberEquals(numberMod(-1, 2), 1)
    assertNumberEquals(numberMod(0, 2), 0)
    assertNumberEquals(numberMod(1, 2), 1)
    assertNumberEquals(numberMod(2, 2), 0)
    assertNumberEquals(numberMod(3, 2), 1)

    assertNumberEquals(numberMod(-3, 3), 0)
    assertNumberEquals(numberMod(-2, 3), 1)
    assertNumberEquals(numberMod(-1, 3), 2)
    assertNumberEquals(numberMod(0, 3), 0)
    assertNumberEquals(numberMod(1, 3), 1)
    assertNumberEquals(numberMod(2, 3), 2)
    assertNumberEquals(numberMod(3, 3), 0)

    assertNumberEquals(numberMod(-3.1, 3), 2.9)
    assertNumberEquals(numberMod(-2.1, 3), 0.9)
    assertNumberEquals(numberMod(-1.1, 3), 1.9)
    assertNumberEquals(numberMod(0.1, 3), 0.1)
    assertNumberEquals(numberMod(1.1, 3), 1.1)
    assertNumberEquals(numberMod(2.1, 3), 2.1)
    assertNumberEquals(numberMod(3.1, 3), 0.1)
    assertNumberEquals(numberMod(-1, 2.5), 1.5)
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
