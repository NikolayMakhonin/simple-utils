import { describe, expect, it } from 'vitest'
import { equalArray } from './equalArray'

describe('equalArray', () => {
  function test(
    a: readonly unknown[],
    b: readonly unknown[],
    expected: boolean,
  ) {
    expect(equalArray(a, b)).toBe(expected)
    // eslint-disable-next-line sonarjs/arguments-order -- the swapped order checks that the order changes no result
    expect(equalArray(b, a)).toBe(expected)
  }

  it('base', () => {
    const item = {}
    test([], [], true)
    test([], [1], false)
    test([1], [1], true)
    test([1], [2], false)
    test([1, 2], [1, 2], true)
    test([1, 2], [1], false)
    test([1, 2], [2, 2], false)
    test([1, 2], [1, 3], false)
    test([item], [item], true)
    test([{}], [{}], false)
    test(['1'], [1], false)
    test([null], [undefined], false)
    test([NaN], [NaN], false)
    // An early return for the same array would give true here, while NaN is not === NaN
    const itemsWithNaN = [NaN]
    test(itemsWithNaN, itemsWithNaN, false)
    test([0], [-0], true)
  })
})
