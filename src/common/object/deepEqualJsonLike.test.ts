import { describe, it, expect } from 'vitest'
import { deepEqualJsonLike } from './deepEqualJsonLike'

describe('deepEqualJsonLike', () => {
  function test(a: unknown, b: unknown, expected: boolean) {
    expect(deepEqualJsonLike(a, b)).toBe(expected)
    expect(deepEqualJsonLike(b, a)).toBe(expected)
  }

  it('base', () => {
    test(null, null, true)
    test(undefined, undefined, true)
    test(null, undefined, true)
    test(null, 0, false)
    test(null, '', false)
    test(null, {}, false)
    test(0, 0, true)
    test(0, 1, false)
    test(0, '0', false)
    test('', '', true)
    test('a', 'b', false)
    test(true, true, true)
    test(true, false, false)

    test([], [], true)
    test([], {}, false)
    test([1], [1], true)
    test([1], [2], false)
    test([1], [1, 2], false)
    test([null], [undefined], true)
    test([[1, [2]]], [[1, [2]]], true)

    test({}, {}, true)
    test({ a: 1 }, { a: 1 }, true)
    test({ a: 1 }, { a: 2 }, false)
    test({ a: 1 }, { b: 1 }, false)
    test({ a: 1, b: 2 }, { b: 2, a: 1 }, true)
    test({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 2 }] } }, true)
    test({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 3 }] } }, false)
  })

  it('null properties', () => {
    test({ a: null }, {}, true)
    test({ a: undefined }, {}, true)
    test({ a: null }, { a: undefined }, true)
    test({ a: null }, { b: null }, true)
    test({ a: null }, { b: 1 }, false)
    test({ a: 1, b: null }, { a: 1 }, true)
    test({ a: 1, b: null }, { a: 1, c: 2 }, false)
  })

  it('a value outside JSON identical to its counterpart is equal', () => {
    const date = new Date(1)
    test(date, date, true)
    test({ a: date }, { a: date }, true)
  })

  it('errors', () => {
    function testError(a: unknown, b: unknown, message: string) {
      expect(() => deepEqualJsonLike(a, b)).toThrow(message)
      expect(() => deepEqualJsonLike(b, a)).toThrow(message)
    }

    testError(
      new Date(1),
      new Date(1),
      '[deepEqualJsonLike] an object of class Date is not a JSON value',
    )
    testError({ a: new Date(1) }, { a: new Date(1) }, 'an object of class Date')
    testError(new Date(1), {}, 'an object of class Date')
    testError(new Date(1), [], 'an object of class Date')
    testError(new Map(), null, 'an object of class Map')
    testError(new (class {})(), null, 'an object of a class without a name')
    testError(NaN, 0, 'NaN is not a JSON value')
    testError(Infinity, 0, 'Infinity is not a JSON value')
    testError(() => {}, 0, 'a function is not a JSON value')
    testError(BigInt(1), 0, 'a bigint is not a JSON value')
    testError(Symbol('s'), 0, 'a symbol is not a JSON value')
  })

  it('special keys', () => {
    test(
      JSON.parse('{"constructor": 1}'),
      JSON.parse('{"constructor": 1}'),
      true,
    )
    test(
      JSON.parse('{"constructor": 1}'),
      JSON.parse('{"constructor": 2}'),
      false,
    )
    test(
      JSON.parse('{"__proto__": {"a": 1}}'),
      JSON.parse('{"__proto__": {"a": 1}}'),
      true,
    )
    test(
      JSON.parse('{"__proto__": {"a": 1}}'),
      JSON.parse('{"__proto__": {"a": 2}}'),
      false,
    )
    test(JSON.parse('{"__proto__": {"a": 1}}'), {}, false)
    test(Object.create(null), {}, true)
    test(Object.assign(Object.create(null), { a: 1 }), { a: 1 }, true)
  })
})
