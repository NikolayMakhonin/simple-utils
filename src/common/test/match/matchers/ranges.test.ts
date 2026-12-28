import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchResultToString } from '../report'
import { matchRange, matchRangeDate, type MatchRangeOptions } from './ranges'

describe('matchRange', () => {
  function test(
    actual: unknown,
    options: MatchRangeOptions | null,
    result: boolean,
  ) {
    expect(match(actual, matchRange(options)).result).toBe(result)
  }

  it('base', () => {
    test([5, 10], null, true)
    test([10, 5], null, false)
    test([5.5, 10], null, false)
    test([5.5, 10], { common: { float: true } }, true)
    test([5, 10], { common: { min: 0, max: 100 } }, true)
    test([5, 200], { common: { min: 0, max: 100 } }, false)
    test([5, 10], { from: { min: 6 } }, false)
    test([5, 10], { to: { max: 9 } }, false)
    test([5, 10], { common: { min: 6 }, from: { min: 0 } }, true)
    test([null, 10], null, false)
    test([null, 10], { from: { optional: true } }, true)
  })

  it('an option of from or to overrides the common one only if it is not null', () => {
    test([5, 10], { common: { min: 6 }, from: { min: null } }, false)
    test([null, 10], { common: { optional: true } }, true)
    test([null, null], { common: { optional: true } }, true)
    test(
      [null, 10],
      { common: { optional: true }, from: { optional: false } },
      false,
    )
  })

  it('a missing value is not compared with the other one', () => {
    // In JavaScript, 5 > null and null > -5 are true
    test([5, null], { to: { optional: true } }, true)
    test([null, -5], { from: { optional: true } }, true)
  })

  it('equal values are a range, and the report names both of a wrong one', () => {
    test([5, 5], null, true)
    const report = matchResultToString(match<unknown>([10, 5], matchRange()))
    expect(report.split('\n')).toEqual([
      'range [number, number]',
      '<and 1>: Expected from <= to, got [10, 5]',
      '  expected: from <= to',
      '  actual: [10, 5]',
    ])
  })
})

describe('matchRangeDate', () => {
  const date = Date.now()
  const date2019 = new Date(2019, 0, 1).getTime()
  const dateHourLater = date + 60 * 60 * 1000

  it('checks its bounds from 2020-01-01 to 15 minutes after the call', () => {
    expect(match([date - 1000, date], matchRangeDate()).result).toBe(true)
    expect(match([date2019, date], matchRangeDate()).result).toBe(false)
    expect(match([date, dateHourLater], matchRangeDate()).result).toBe(false)
  })

  it('common sets other bounds, and null keeps the default one', () => {
    function test(
      actual: [number, number],
      common: MatchRangeOptions['common'],
      result: boolean,
    ) {
      expect(match(actual, matchRangeDate({ common })).result).toBe(result)
    }
    test([date2019, date], { min: 0 }, true)
    test([date2019, date], { min: null }, false)
    test([date, dateHourLater], { max: dateHourLater }, true)
    test([date, dateHourLater], { min: 0 }, false)
  })

  it('without common, the options of from and to override the default bounds', () => {
    const matcher = matchRangeDate({ from: { min: 0 } })
    expect(match([date2019, date], matcher).result).toBe(true)
    expect(match([date, date2019], matcher).result).toBe(false)
  })
})
