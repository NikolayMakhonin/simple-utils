import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArray, matchArrayIncludes, matchArrayItem } from './arrays'
import { MatcherArray } from './MatcherArray'
import { matchInt } from './numbers'

describe('matchArray', () => {
  function test(actual: unknown, expected: unknown[] | null, result: boolean) {
    expect(match(actual, matchArray(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test({}, null, false)
    test([], null, true)
    test([], [], true)
    test([1], [], false)
    test([1], [1], true)
    test([1, 2], [1, 3], false)
  })

  it('an array among the expected items matches only itself, so it needs a matcher', () => {
    const item = [1]
    test([item], [item], true)
    test([[1]], [[1]], false)
    test([[1]], [matchArray([1])], true)
  })

  it('a wrong length is the reason, without a comparison of the items', () => {
    const { cause, nested } = match([1, 2], matchArray([1]))
    expect(cause).toBe('Expected array length to be 1, got 2')
    expect(nested).toBeUndefined()
  })

  it('the result holds one nested result for each item', () => {
    expect(match([1, 2], matchArray([1, 2])).nested).toHaveLength(2)
  })

  it('errors', () => {
    const matcher = new MatcherArray<number[]>({
      expected: [1],
      matchType: 'other' as 'equals',
    })
    expect(() => match([1], matcher)).toThrow('Unknown matchType "other"')
  })
})

describe('matchArrayIncludes', () => {
  function test(actual: unknown, expected: unknown[], result: boolean) {
    expect(match(actual, matchArrayIncludes(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, [], false)
    test([], [], true)
    test([1], [], true)
    test([1, 2], [2], true)
    test([1, 2], [2, 1], true)
    test([1, 2], [1, 3], false)
    test([], [1], false)
    test([1], [undefined], false)
    test([1, undefined], [undefined], true)
  })

  it('one item does for several expected ones', () => {
    test([1], [1, 1], true)
  })

  it('an expected item that is not found', () => {
    const { nested } = match([1, 2], matchArrayIncludes([2, 3]))
    expect(nested).toEqual([
      {
        actualKey: undefined,
        expectedKey: 1,
        result: {
          actual: [1, 2],
          expected: 3,
          result: false,
          cause: 'No item matches',
        },
      },
    ])
  })
})

describe('matchArrayItem', () => {
  function test(
    actual: unknown[],
    expectedLength: null | number,
    result: boolean,
  ) {
    const matcher = matchArrayItem<unknown>(expectedLength, matchInt())
    expect(match(actual, matcher).result).toBe(result)
  }

  it('base', () => {
    test([], null, true)
    test([1, 2], null, true)
    test([1, 'a'], null, false)
    test([1, 2], 2, true)
    test([1, 2], 3, false)
  })
})
