import { describe, expect, it } from 'vitest'
import { argsToString, expectedToString, isMatcher } from './helpers'
import { matchCustom, matchInt } from './matchers'

describe('isMatcher', () => {
  it('base', () => {
    expect(isMatcher(undefined)).toBe(false)
    expect(isMatcher(null)).toBe(false)
    expect(isMatcher({ match: () => true })).toBe(false)
    expect(isMatcher(matchInt())).toBe(true)
  })
})

describe('expectedToString', () => {
  function test(expected: unknown, text: string) {
    expect(expectedToString(expected)).toBe(text)
  }

  it('base', () => {
    test(undefined, 'undefined')
    test(null, 'null')
    test(5, '5')
    test('5', '"5"')
    test(['5', { a: 1 }], '["5", Object]')
    test([1, 2, 3, 4, 5], '[1, 2, 3, 4, 5]')
    test([1, 2, 3, 4, 5, 6], '[1, 2, 3, 4, 5, ...]')
    test(matchInt({ min: 1 }), 'number({min: 1})')
    test({ a: matchInt({ min: 1 }) }, '{a: number({min: 1})}')
    test(function func() {}, 'function func')
    class Item {
      a = 1
    }
    test(new Item(), 'Item {a: 1}')
  })

  it('a name that depends on the actual value', () => {
    const matcher = matchCustom<number>(
      actual => `name for ${actual}`,
      () => true,
    )
    expect(expectedToString(matcher, 1)).toBe('name for 1')
    expect(expectedToString([matcher], 1)).toBe('[name for undefined]')
  })

  it('a long name is cut only inside a list', () => {
    const matcher50 = matchCustom('a'.repeat(50), () => true)
    const matcher51 = matchCustom('a'.repeat(51), () => true)
    test([matcher50], `[${'a'.repeat(50)}]`)
    test([matcher51], `[${'a'.repeat(49)}…]`)
    test(matcher51, 'a'.repeat(51))
  })
})

describe('argsToString', () => {
  function test(args: null | object, excludeKeys: string[], text: string) {
    expect(argsToString(args, ...excludeKeys)).toBe(text)
  }

  it('base', () => {
    test(null, [], '')
    test({}, [], '')
    test({ name: 'a', expected: 1 }, [], '')
    test({ a: null, b: undefined, c: false }, [], '')
    test({ a: true, b: 0, c: '' }, [], '({a: true, b: 0, c: ""})')
    test({ name: 'a', expected: 1, b: 2, c: null }, [], '({b: 2})')
  })

  it('excludeKeys', () => {
    test({ a: 1, b: 2, c: 3 }, ['a', 'c'], '({b: 2})')
    test({ a: 1 }, ['a'], '')
  })
})
