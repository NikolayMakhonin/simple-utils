import { describe, expect, it } from 'vitest'
import { match } from '../match'
import type { MatcherNumberArgs } from './MatcherNumber'
import { matchFloat, matchInt, matchIntDate, matchNumber } from './numbers'

describe('matchNumber', () => {
  function test(
    actual: unknown,
    args: MatcherNumberArgs | null,
    result: boolean,
  ) {
    expect(match(actual, matchNumber(args)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test('1', null, false)
    test(1, null, true)
    test(1.5, null, false)
    test(NaN, null, false)
    test(Infinity, null, false)
    test(1, { float: false }, true)
    test(1.5, { float: false }, false)
    test(1.5, { float: true }, true)
    test(0, { min: 0, max: 1 }, true)
    test(-1, { min: 0 }, false)
    test(2, { max: 1 }, false)
  })

  it('allowNaN and allowInfinity', () => {
    test(NaN, {}, false)
    test(NaN, { allowNaN: true }, true)
    test(NaN, { allowInfinity: true }, false)
    test(Infinity, {}, false)
    test(Infinity, { allowInfinity: true }, true)
    test(-Infinity, { allowInfinity: true, min: 0 }, false)
    test(Infinity, { allowNaN: true }, false)
  })

  it('a bound of NaN rejects every number', () => {
    test(5, { min: NaN }, false)
    test(5, { max: NaN }, false)
  })

  it('NaN with allowNaN matches also outside of the bounds, but an infinite number does not', () => {
    test(NaN, { allowNaN: true, min: 0, max: 1 }, true)
    test(Infinity, { allowInfinity: true, max: 1 }, false)
  })

  it('the reasons', () => {
    function testCause(
      actual: number,
      args: null | MatcherNumberArgs,
      cause: string,
    ) {
      expect(match(actual, matchNumber(args)).cause).toBe(cause)
    }
    testCause(NaN, null, 'Expected number, got NaN')
    testCause(-Infinity, null, 'Expected finite number, got -Infinity')
    testCause(1.5, null, 'Expected integer, got 1.5')
    testCause(1, { min: 2 }, 'Expected number to be >= 2, got 1')
    testCause(3, { max: 2 }, 'Expected number to be <= 2, got 3')
  })
})

describe('matchInt and matchFloat', () => {
  it('base', () => {
    function test(actual: number, isInt: boolean, isFloat: boolean) {
      const args = { min: 0, max: 2 }
      expect(match(actual, matchInt(args)).result).toBe(isInt)
      expect(match(actual, matchFloat(args)).result).toBe(isFloat)
    }
    test(1, true, true)
    test(1.5, false, true)
    test(-1, false, false)
    test(2.5, false, false)
  })
})

describe('matchIntDate', () => {
  const YEAR = 365.25 * 24 * 60 * 60 * 1000

  it('without options, 10 years before and after the call', () => {
    const date = Date.now()
    function test(years: number, result: boolean) {
      const actual = date + Math.round(years * YEAR)
      expect(match(actual, matchIntDate()).result).toBe(result)
    }
    test(0, true)
    test(-9.9, true)
    test(-10.1, false)
    test(9.9, true)
    test(10.1, false)
  })

  it('min and max', () => {
    expect(match(1, matchIntDate({ min: 0 })).result).toBe(true)
    expect(match(1, matchIntDate({ min: 2 })).result).toBe(false)
    expect(match(1, matchIntDate({ max: 2 })).result).toBe(false)
    expect(match(1, matchIntDate({ min: 0, max: 0 })).result).toBe(false)
  })

  it('a name of its own', () => {
    expect(matchIntDate({ name: 'Created' }).toString()).toBe('Created')
    expect(matchIntDate({ name: null }).toString()).toBe('int date')
  })
})
