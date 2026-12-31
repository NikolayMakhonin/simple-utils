import { describe, it, expect, vi } from 'vitest'
import { deepEqual } from 'src/common/object/deepEqual'
import { converterJson } from './converterJson'
import { converterTypedJson } from './converterTypedJson'

describe('converterTypedJson', () => {
  /** Checks what the value becomes, and that it comes back from the JSON of this, which holds nothing that JSON changes */
  function test(value: unknown, expected: unknown) {
    const data: unknown = converterTypedJson.to(value)
    expect(data).toStrictEqual(expected)
    const result: unknown = converterTypedJson.from(
      converterJson.from(converterJson.to(data)),
    )
    expect(deepEqual(result, value)).toBe(true)
  }

  it('base', () => {
    const values = [
      null,
      false,
      true,
      0,
      1.5,
      '',
      '$undefined',
      [],
      {},
      [1, [null, { a: [true] }]],
      { a: 1, b: { c: null } },
      { $a: 1, b: 2 },
      { $a: 1, $b: 2 },
      { a$: 1 },
    ]
    values.forEach(value => {
      test(value, value)
    })
  })

  it('values that JSON cannot hold', () => {
    test(undefined, { $undefined: true })
    test(NaN, { $number: 'NaN' })
    test(Infinity, { $number: 'Infinity' })
    test(-Infinity, { $number: '-Infinity' })
    test(-0, { $number: '-0' })
    test(BigInt(2) ** BigInt(70), { $bigint: '1180591620717411303424' })

    test(new Date(Date.UTC(2026, 11, 31)), {
      $Date: '2026-12-31T00:00:00.000Z',
    })
    test(new Date(8.64e15), { $Date: '+275760-09-13T00:00:00.000Z' })
    test(new Date(NaN), { $Date: null })
    test(/a/gu, { $RegExp: '/a/gu' })
    test(/[/a]\/\n/u, { $RegExp: '/[/a]\\/\\n/u' })

    test(new Map(), { $Map: [] })
    test(new Map([['a', 1]]), { $Map: [['a', 1]] })
    test(new Set(), { $Set: [] })
    test(new Set([1, 'a']), { $Set: [1, 'a'] })
  })

  it('objects that hold a primitive value', () => {
    function wrap(value: unknown): unknown {
      return Object(value)
    }
    test(wrap(1), { $Number: 1 })
    test(wrap(-0), { $Number: { $number: '-0' } })
    test(wrap('a'), { $String: 'a' })
    test(wrap(false), { $Boolean: false })
  })

  it('ArrayBuffer and its views', () => {
    const { buffer } = new Uint8Array([0, 1, 2, 255])
    test(buffer, { $ArrayBuffer: [0, 1, 2, 255] })
    test(new DataView(buffer, 1, 2), { $DataView: [1, 2] })
    test(new Uint8Array(buffer, 1, 2), { $Uint8Array: [1, 2] })
    test(new Int8Array([-1]), { $Int8Array: [-1] })
    test(new Uint8ClampedArray([1]), { $Uint8ClampedArray: [1] })
    test(new Int16Array([-300]), { $Int16Array: [-300] })
    test(new Uint16Array([300]), { $Uint16Array: [300] })
    test(new Int32Array([-70_000]), { $Int32Array: [-70_000] })
    test(new Uint32Array([70_000]), { $Uint32Array: [70_000] })
    test(new BigInt64Array([BigInt(-1)]), {
      $BigInt64Array: [{ $bigint: '-1' }],
    })
    test(new BigUint64Array([BigInt(1)]), {
      $BigUint64Array: [{ $bigint: '1' }],
    })
    test(new Float32Array([0.5]), { $Float32Array: [0.5] })
    test(new Float64Array([0.1, NaN]), {
      $Float64Array: [0.1, { $number: 'NaN' }],
    })
    // Node.js before version 24 does not have this class
    if (typeof globalThis.Float16Array !== 'undefined') {
      test(new Float16Array([0.5]), { $Float16Array: [0.5] })
    }
  })

  it('converts everything inside of arrays, objects, Maps, and Sets, and leaves the value as it is', () => {
    const value = Object.freeze({
      list: Object.freeze([undefined, [NaN], { a: undefined }]),
      map: new Map<unknown, unknown>([[{ id: -0 }, new Set([undefined])]]),
    })
    test(value, {
      list: [
        { $undefined: true },
        [{ $number: 'NaN' }],
        { a: { $undefined: true } },
      ],
      map: {
        $Map: [[{ id: { $number: '-0' } }, { $Set: [{ $undefined: true }] }]],
      },
    })
    const withHole: unknown[] = []
    withHole[1] = 1
    test(withHole, [{ $undefined: true }, 1])
    test(
      JSON.parse('{"__proto__": {"a": 1}}'),
      JSON.parse('{"__proto__": {"a": 1}}'),
    )
  })

  it('an object with one key that begins with a dollar sign', () => {
    test({ $gt: 5 }, { $Object: { $gt: 5 } })
    test({ $undefined: true }, { $Object: { $undefined: true } })
    test(
      { $Object: { $Object: 1 } },
      {
        $Object: { $Object: { $Object: { $Object: 1 } } },
      },
    )
    test({ $a: undefined }, { $Object: { $a: { $undefined: true } } })
    test([{ $: null }], [{ $Object: { $: null } }])
  })

  it('from: leaves an unknown name after the dollar sign, as data that `to` has not made can have it', () => {
    for (const key of [
      '$gt',
      '$',
      '$date',
      '$constructor',
      '$toString',
      '$__proto__',
    ]) {
      expect(
        converterTypedJson.from({ [key]: { $undefined: true } }),
      ).toStrictEqual({
        [key]: undefined,
      })
    }
    expect(converterTypedJson.from({ $Object: 1 })).toStrictEqual({
      $Object: 1,
    })
  })

  it('a value of another type stays the same', () => {
    class Item {
      id = undefined
    }
    class NamedMap extends Map<string, number> {}
    class NamedBytes extends Uint8Array {}
    const classes = { Map: class extends Item {} }
    for (const value of [
      () => 1,
      Symbol('a'),
      new Item(),
      new NamedMap(),
      new NamedBytes(1),
      // Another class with the name Map
      new classes.Map(),
      // An object of a derived class can have Map as its constructor
      Object.setPrototypeOf(new Map(), Object.create(Map.prototype) as object),
      // This object has no constructor
      Object.create(Object.create(null) as object),
      new Error('a'),
      new WeakMap(),
    ] as unknown[]) {
      expect(converterTypedJson.to(value)).toBe(value)
      expect(converterTypedJson.to([value])).toStrictEqual([value])
    }
  })

  it('to: leaves out a property whose key is a symbol, or that is not enumerable, as JSON.stringify does', () => {
    const value = Object.defineProperty({ a: 1, [Symbol('b')]: 2 }, 'c', {
      value: 3,
      enumerable: false,
    })
    expect(converterTypedJson.to(value)).toStrictEqual({ a: 1 })
    expect(JSON.stringify(value)).toBe('{"a":1}')
  })

  it('errors', () => {
    const errors: [data: unknown, message: string][] = [
      [
        { $number: 'Infinty' },
        '[converterTypedJson] $number (Infinty) should be NaN, Infinity, -Infinity, or -0',
      ],
      [
        { $number: null },
        '[converterTypedJson] $number (null) should be NaN, Infinity, -Infinity, or -0',
      ],
      [
        { $Date: 'today' },
        '[converterTypedJson] $Date (today) should be a date, such as 2026-12-31T00:00:00.000Z',
      ],
    ]
    for (const [data, message] of errors) {
      expect(() => {
        converterTypedJson.from([data])
      }).toThrow(new Error(message))
    }
    for (const data of [
      { $bigint: 'a' },
      { $RegExp: 'a' },
      { $RegExp: '/(/u' },
    ]) {
      expect(() => {
        converterTypedJson.from(data)
      }).toThrow(SyntaxError)
    }
    expect(() => {
      converterTypedJson.from({ $Map: [1] })
    }).toThrow(TypeError)

    const cyclic: unknown[] = []
    cyclic.push(cyclic)
    expect(() => {
      converterTypedJson.to(cyclic)
    }).toThrow()
  })

  it('from: throws if the environment has no such class', () => {
    vi.stubGlobal('Float16Array', undefined)
    try {
      expect(() => {
        converterTypedJson.from({ $Float16Array: [1] })
      }).toThrow(
        new Error(
          '[converterTypedJson] this environment has no class Float16Array',
        ),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
