import { describe, it, expect } from 'vitest'
import { converterMapToObject } from './converterMapToObject'

describe('converterMapToObject', () => {
  it('base', () => {
    expect(JSON.stringify(converterMapToObject.to(new Map()))).toBe('{}')
    expect(
      JSON.stringify(
        converterMapToObject.to(
          new Map<string, unknown>([
            ['b', 1],
            ['a', null],
          ]),
        ),
      ),
    ).toBe('{"b":1,"a":null}')

    expect(converterMapToObject.from({})).toEqual(new Map())
    const map = converterMapToObject.from({ b: 1, a: null })
    expect(Array.from(map.entries())).toEqual([
      ['b', 1],
      ['a', null],
    ])
  })

  it('order of the entries', () => {
    function test(keys: string[], keysExpected: string[]) {
      const obj = converterMapToObject.to(new Map(keys.map(key => [key, 1])))
      const map = converterMapToObject.from(obj)
      expect(Array.from(map.keys())).toEqual(keysExpected)
    }
    test(['b', 'a', '-1', '1.5', '010'], ['b', 'a', '-1', '1.5', '010'])
    test(['b', '10', 'a', '9', '0'], ['0', '9', '10', 'b', 'a'])
    test(['4294967295', '4294967294'], ['4294967294', '4294967295'])
    test(['4294967296', '4294967295'], ['4294967296', '4294967295'])
  })

  it('special keys', () => {
    const obj = converterMapToObject.to(
      new Map<string, unknown>([
        ['__proto__', { isAdmin: true }],
        ['constructor', 2],
      ]),
    )
    expect(Object.getPrototypeOf(obj)).toBe(Object.prototype)
    expect(obj.isAdmin).toBeUndefined()
    expect(JSON.stringify(obj)).toBe(
      '{"__proto__":{"isAdmin":true},"constructor":2}',
    )
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined()

    const map = converterMapToObject.from(
      JSON.parse('{"__proto__": {"a": 1}}') as Record<string, unknown>,
    )
    expect(Array.from(map.entries())).toEqual([['__proto__', { a: 1 }]])
  })

  it('inherited properties', () => {
    const obj = Object.create({ inherited: 1 }) as Record<string, unknown>
    obj.own = 2
    expect(Array.from(converterMapToObject.from(obj).entries())).toEqual([
      ['own', 2],
    ])
  })
})
