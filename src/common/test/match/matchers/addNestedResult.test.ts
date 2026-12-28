import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArray } from './arrays'

describe('maxReportItems', () => {
  function test(
    actual: number[],
    maxReportItems: null | number,
    cause: undefined | string,
    nestedCount: number,
  ) {
    const expected = actual.map(() => 1)
    const matcher = matchArray(expected).set({ maxReportItems })
    const result = match(actual, matcher)
    expect(result.cause).toBe(cause)
    expect(result.nested).toHaveLength(nestedCount)
  }

  it('limits the nested results, and the reason tells that there are more', () => {
    const mismatches = Array.from({ length: 11 }, () => 0)
    test(mismatches.slice(1), null, undefined, 10)
    test(
      mismatches,
      null,
      'More than 10 mismatches, only the first 10 are shown',
      10,
    )
    test([0, 0, 0], 2, 'More than 2 mismatches, only the first 2 are shown', 2)
    test([0], 0, 'More than 0 mismatches, only the first 0 are shown', 0)
  })

  it('only the mismatches count if there are any, and else the matches', () => {
    test([1, 1, 0, 1, 0], null, undefined, 2)
    test([1, 1, 1], 2, undefined, 2)
  })
})
