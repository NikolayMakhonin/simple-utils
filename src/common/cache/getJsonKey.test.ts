import { describe, it, expect } from 'vitest'
import { getJsonKey } from './getJsonKey'

describe('getJsonKey', () => {
  function test(value: unknown, expected: string) {
    expect(getJsonKey(value)).toBe(expected)
  }

  it('base', () => {
    test(null, 'null')
    test(undefined, 'null')
    test(0, '0')
    test('', '""')
    test(true, 'true')
    test([], '[]')
    test([null, undefined], '[null,null]')
    test({}, '{}')
    test({ a: null, b: undefined }, '{}')
    test({ b: 1, a: 2 }, '{"a":2,"b":1}')
    test({ b: [{ d: 1, c: null }], a: {} }, '{"a":{},"b":[{"d":1}]}')
  })

  it('errors', () => {
    expect(() => getJsonKey(() => {})).toThrow('a function is not a JSON value')
    expect(() => getJsonKey(Symbol('s'))).toThrow(
      'a symbol is not a JSON value',
    )
  })
})
