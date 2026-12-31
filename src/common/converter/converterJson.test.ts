import { describe, it, expect } from 'vitest'
import { converterJson } from './converterJson'

describe('converterJson', () => {
  it('base', () => {
    expect(converterJson.to(null)).toBe('null')
    expect(converterJson.to(undefined)).toBe('null')
    expect(converterJson.to(0)).toBe('0')
    expect(converterJson.to({ a: [1, null] })).toBe(
      '{\n  "a": [\n    1,\n    null\n  ]\n}',
    )

    expect(converterJson.from('null')).toBeNull()
    expect(converterJson.from('{"a": [1, null]}')).toEqual({ a: [1, null] })
  })

  it('undefined comes back as null, and a property with undefined is left out', () => {
    expect(converterJson.to([undefined, { a: undefined }])).toBe(
      '[\n  null,\n  {}\n]',
    )
  })

  it('throws for a value that JSON cannot hold exactly, also inside of arrays and objects', () => {
    const values: [value: unknown, description: string][] = [
      [new Date(0), 'an object of class Date'],
      [new Map(), 'an object of class Map'],
      [NaN, 'NaN'],
      [Infinity, 'Infinity'],
      [() => 0, 'a function'],
      [Symbol('a'), 'a symbol'],
      // JSON.stringify would write the result of toJSON in place of the object
      [{ a: 1, toJSON: () => 2 }, 'a function'],
    ]
    for (const [value, description] of values) {
      for (const data of [value, [value], { a: value }, [{ a: [value] }]]) {
        expect(() => converterJson.to(data)).toThrow(
          new Error(`[converterJson] ${description} is not a JSON value`),
        )
      }
    }
  })

  it('errors', () => {
    const cyclic: { self?: unknown } = {}
    cyclic.self = cyclic
    for (const value of [1n, cyclic]) {
      expect(() => converterJson.to(value)).toThrow(TypeError)
    }
    expect(() => {
      converterJson.from('{')
    }).toThrow(SyntaxError)
  })
})
