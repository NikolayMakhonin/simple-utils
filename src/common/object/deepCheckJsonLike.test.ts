import { describe, expect, it } from 'vitest'
import { deepCheckJsonLike } from './deepCheckJsonLike'

describe('deepCheckJsonLike', () => {
  // The argument description is null if the value should pass. If it should throw, it is the text by which the message
  // of the error describes the value
  function test(value: unknown, description: null | string) {
    if (description == null) {
      expect(() => deepCheckJsonLike(value, 'caller')).not.toThrow()
    } else {
      expect(() => deepCheckJsonLike(value, 'caller')).toThrow(
        new Error(`[caller] ${description} is not a JSON value`),
      )
    }
  }

  it('base', () => {
    test(null, null)
    test(undefined, null)
    test(false, null)
    test(0, null)
    test('', null)
    test([], null)
    test({}, null)
    test([1, null, undefined, 'a', true], null)
    test({ a: 1, b: null, c: undefined, d: 'a', e: true }, null)
    test([[1], { a: [{ b: [[]] }] }], null)
    test({ __proto__: null, a: 1 }, null)
  })

  it('errors', () => {
    test(NaN, 'NaN')
    test(new Date(0), 'an object of class Date')
    test([1, NaN], 'NaN')
    test({ a: 1, b: NaN }, 'NaN')
    test([{ a: 1, b: [1, [new Map()]] }], 'an object of class Map')
    test({ a: { b: [{ c: 1 }, { c: () => 0 }] } }, 'a function')
    test({ __proto__: null, a: NaN }, 'NaN')
    test(JSON.parse('{"a": 1e999}'), 'Infinity')
    // The first one of several is reported
    test([new Date(0), NaN], 'an object of class Date')
  })

  it('checks no property that an object inherits from Object.prototype', () => {
    const objectPrototype = Object.prototype as { inherited?: unknown }
    objectPrototype.inherited = NaN
    try {
      test({ a: 1 }, null)
    } finally {
      delete objectPrototype.inherited
    }
  })

  it('throws for an object that refers to itself', () => {
    const cyclic: { self?: unknown } = {}
    cyclic.self = [cyclic]
    // The class of the error for a full stack differs between browsers
    expect(() => deepCheckJsonLike(cyclic, 'caller')).toThrow()
  })
})
