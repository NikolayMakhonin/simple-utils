import { describe, it, expect } from 'vitest'
import { deepEqual } from './deepEqual'

describe('deepEqual', () => {
  function test(a: unknown, b: unknown, expected: boolean) {
    expect(deepEqual(a, b)).toBe(expected)
    // eslint-disable-next-line sonarjs/arguments-order -- the swapped order checks that the order changes no result
    expect(deepEqual(b, a)).toBe(expected)
  }

  /** Checks that two values from the function are equal, although they are not one object, and that no other value is */
  function testContent(create: () => unknown, others: unknown[]) {
    test(create(), create(), true)
    test([{ a: create() }], [{ a: create() }], true)
    others.forEach(o => {
      test(create(), o, false)
    })
  }

  it('base', () => {
    const values = [
      null,
      undefined,
      false,
      true,
      0,
      -0,
      1,
      NaN,
      Infinity,
      -Infinity,
      '',
      '0',
      'a',
      BigInt(0),
      BigInt(1),
      Symbol('a'),
      Symbol('a'),
      () => {},
      () => {},
      [],
      {},
    ]
    values.forEach((a, i) => {
      values.forEach((b, j) => {
        test(a, b, i === j)
      })
    })
  })

  it('arrays', () => {
    test([], [], true)
    test([], { length: 0 }, false)
    test([1], [1], true)
    test([1], [2], false)
    test([1], [1, 2], false)
    test([1, 2], [2, 1], false)
    test([null], [undefined], false)
    test([undefined], [], false)
    test([NaN, -0], [NaN, -0], true)
    test([0], [-0], false)
    test([[1, [2]]], [[1, [2]]], true)
    test([[1, [2]]], [[1, [3]]], false)
  })

  it('plain objects', () => {
    test({}, {}, true)
    test({ a: 1 }, { a: 1 }, true)
    test({ a: 1 }, { a: 2 }, false)
    test({ a: 1 }, { b: 1 }, false)
    test({ a: 1, b: 2 }, { b: 2, a: 1 }, true)
    test({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 2 }] } }, true)
    test({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 3 }] } }, false)
    // Without a prototype, an object is a plain one too
    test({ __proto__: null, a: 1 }, { a: 1 }, true)
  })

  it('a property with the value null, one with undefined, and an absent one differ', () => {
    test({ a: null }, {}, false)
    test({ a: undefined }, {}, false)
    test({ a: null }, { a: undefined }, false)
    test({ a: undefined }, { a: undefined }, true)
    test({ a: undefined }, { b: undefined }, false)
  })

  it('compares the properties whose keys are symbols, not enumerable, or named like members of Object.prototype', () => {
    const key = Symbol('key')
    test({ [key]: 1 }, { [key]: 1 }, true)
    test({ [key]: 1 }, { [key]: 2 }, false)
    test({ [key]: 1 }, {}, false)

    function createWithHidden(value: number) {
      return Object.defineProperty({}, 'hidden', { value, enumerable: false })
    }
    test(createWithHidden(1), createWithHidden(1), true)
    test(createWithHidden(1), createWithHidden(2), false)
    test(createWithHidden(1), {}, false)

    test({ constructor: 1 }, { a: 1 }, false)
    test({ toString: undefined }, { a: undefined }, false)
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
  })

  it('Date, RegExp, and the objects of Number, String, and Boolean', () => {
    testContent(() => new Date(1), [new Date(2), new Date(NaN), 1, {}])
    testContent(() => new Date(NaN), [new Date(0)])
    testContent(() => /a/gu, [/a/u, /b/gu, '/a/gu', {}])
    // eslint-disable-next-line no-new-wrappers, sonarjs/no-primitive-wrappers -- the object of a number is what this checks
    testContent(() => new Number(0), [new Number(1), new Number(-0), 0, {}])
    // eslint-disable-next-line no-new-wrappers, sonarjs/no-primitive-wrappers -- the object of a text is what this checks
    testContent(() => new String('a'), [new String('b'), 'a', ['a'], {}])
    // eslint-disable-next-line no-new-wrappers, sonarjs/no-primitive-wrappers -- the object of a boolean is what this checks
    testContent(() => new Boolean(false), [new Boolean(true), false, {}])
  })

  it('Map and Set, in any order of their entries', () => {
    testContent(
      () => new Set([1, { a: 1 }]),
      [new Set([1]), new Set([1, { a: 2 }]), new Set([1, { a: 1 }, 2]), {}, []],
    )
    test(new Set([1, { a: 1 }]), new Set([{ a: 1 }, 1]), true)
    // Each item counts once
    test(new Set([{ a: 1 }, { a: 1 }]), new Set([{ a: 1 }, { a: 2 }]), false)

    testContent(
      () => new Map<unknown, unknown>([['a', [1]]]),
      [
        new Map([['a', [2]]]),
        new Map([['b', [1]]]),
        new Map(),
        new Set([['a', [1]]]),
        { a: [1] },
      ],
    )
    test(
      new Map([
        [{ id: 1 }, 'a'],
        [{ id: 2 }, 'b'],
      ]),
      new Map([
        [{ id: 2 }, 'b'],
        [{ id: 1 }, 'a'],
      ]),
      true,
    )
  })

  it('Map and Set with entries that both of them hold, and entries that are only equal', () => {
    const item = { a: 1 }
    test(new Set([item, { a: 2 }]), new Set([{ a: 2 }, item]), true)
    test(new Set([item, { a: 1 }]), new Set([{ a: 1 }, item]), true)
    test(new Set([item, { a: 1 }]), new Set([{ a: 2 }, item]), false)
    test(new Set([item, 1]), new Set([item, 2]), false)

    test(new Map([[item, 1]]), new Map([[item, 2]]), false)
    // As sets of entries, both hold { a: 1 } with 1 and { a: 1 } with 2
    const itemEqual = { a: 1 }
    test(
      new Map([
        [item, 1],
        [itemEqual, 2],
      ]),
      new Map([
        [item, 2],
        [itemEqual, 1],
      ]),
      true,
    )
  })

  it('Map and Set with many entries in another order', () => {
    const items = Array.from({ length: 100_000 }, (_, i) => i)
    const itemsReversed = [...items].reverse()
    test(new Set(items), new Set(itemsReversed), true)
    test(
      new Map(items.map(o => [o, [o]])),
      new Map(itemsReversed.map(o => [o, [o]])),
      true,
    )
    test(new Set(items), new Set([...itemsReversed.slice(1), -1]), false)
  })

  it('ArrayBuffer and its views, by their class and their bytes', () => {
    testContent(
      () => new Uint8Array([1, 2]),
      [
        new Uint8Array([1, 3]),
        new Uint8Array([1]),
        new Int8Array([1, 2]),
        new Uint8Array([1, 2]).buffer,
        [1, 2],
      ],
    )
    testContent(
      () => new Uint8Array([1, 2]).buffer,
      [new Uint8Array([1, 3]).buffer, new DataView(new ArrayBuffer(2))],
    )
    testContent(() => new Float64Array([NaN, 0]), [new Float64Array([NaN, -0])])
    // Only the bytes that the view shows count
    test(
      new Uint8Array(new Uint8Array([0, 1, 2, 3]).buffer, 1, 2),
      new Uint8Array([1, 2]),
      true,
    )
    test(
      new DataView(new Uint8Array([0, 1]).buffer, 1),
      new DataView(new Uint8Array([1]).buffer),
      true,
    )
  })

  it('an object of any other class equals only itself', () => {
    class Item {
      id = 1
    }
    class NamedMap extends Map<string, number> {
      name = 'a'
    }
    class NamedBytes extends Uint8Array {
      name = 'a'
    }
    class NamedBuffer extends ArrayBuffer {
      name = 'a'
    }
    const creates: (() => unknown)[] = [
      () => new Item(),
      () => new NamedMap(),
      () => new NamedBytes(1),
      () => new NamedBuffer(1),
      () => new Error('a'),
      () => new WeakMap(),
      () => Promise.resolve(),
    ]
    creates.forEach(create => {
      const value = create()
      test([value], [value], true)
      test([value], [create()], false)
    })
    test(new Item(), { id: 1 }, false)
    test(new NamedMap(), new Map(), false)
  })

  it('for two objects that refer to themselves, throws the error of the engine for a full stack', () => {
    function createCycle() {
      const items: unknown[] = []
      items.push(items)
      return items
    }
    const items = createCycle()
    test(items, items, true)
    expect(() => deepEqual(createCycle(), createCycle())).toThrow()
  })
})
