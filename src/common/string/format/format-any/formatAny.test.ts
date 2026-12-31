import { describe, it, expect } from 'vitest'
import { formatAny } from './formatAny'
import type { FormatAnyOptions } from './types'
import { formatDate } from '../formatDate'
import { getObjectId } from '../getObjectId'

describe('formatAny', () => {
  function test(
    value: unknown,
    expected: string,
    options?: null | FormatAnyOptions,
  ) {
    expect(formatAny(value, options)).toBe(expected)
  }

  it('base', () => {
    test(undefined, 'undefined')
    test(null, 'null')
    test(0, '0')
    test(-1.5, '-1.5')
    test(NaN, 'NaN')
    test(true, 'true')
    test(10n, '10n')
    test(Symbol('a'), 'Symbol(a)')
    test('', '')
    test('a', 'a')

    test([], '[]')
    test([1], '[1]')
    test([1, 'a', null, undefined], '[1, "a", null, undefined]')
    test([[1, 2], []], '[[1, 2], []]')

    test({}, '{}')
    test({ a: 1 }, '{a: 1}')
    test({ a: 1, b: 'x', c: [true] }, '{a: 1, b: "x", c: [true]}')
    test({ a: { b: {} } }, '{a: {b: {}}}')
  })

  it('pretty', () => {
    const options = { pretty: true }
    test([], '[]', options)
    test({}, '{}', options)
    test([1, 2], '[\n  1,\n  2\n]', options)
    test(
      { a: 1, b: [1, { c: 2 }], d: {} },
      '{\n  a: 1,\n  b: [\n    1,\n    {\n      c: 2\n    }\n  ],\n  d: {}\n}',
      options,
    )
  })

  it('maxItems', () => {
    test([1, 2, 3], '[1, 2, ...]', { maxItems: 2 })
    test([1, 2], '[1, 2]', { maxItems: 2 })
    // A fraction counts as the integer below it
    test([1, 2, 3], '[1, 2, ...]', { maxItems: 2.9 })
    test([1, 2], '[...]', { maxItems: 0 })
    test([], '[]', { maxItems: 0 })
    test({ a: 1, b: 2, c: 3 }, '{a: 1, b: 2, ...}', { maxItems: 2 })
    test({ a: 1 }, '{...}', { maxItems: 0 })
    test([1, 2, 3], '[\n  1,\n  2,\n  ...\n]', { maxItems: 2, pretty: true })
    test({ a: [1, 2] }, '{\n  a: [\n    1,\n    ...\n  ]\n}', {
      maxItems: 1,
      pretty: true,
    })
    const map = new Map([
      ['a', 1],
      ['b', 2],
    ])
    test(map, 'Map [["a", 1], ["b", 2]]', { maxItems: 2 })
    test(map, 'Map [["a", 1], ...]', { maxItems: 1 })
    test(map, 'Map [...]', { maxItems: 0 })
  })

  it('filter', () => {
    function filter(_path: readonly string[], value: unknown) {
      return value !== 2
    }
    test([1, 2, 3], '[1, 3]', { filter })
    test({ a: 1, b: 2, c: 3 }, '{a: 1, c: 3}', { filter })
    test([1, 3, 2], '[1, 3]', { filter, maxItems: 2 })
    test([1, 2, 3, 4], '[1, 3, ...]', { filter, maxItems: 2 })
    test({ a: { b: 1 } }, '{a: {}}', { filter: path => path.length < 2 })
    test(
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
      'Map [["a", 1], ["c", 3]]',
      { filter },
    )
    test(new Set([1, 2, 3]), 'Set [1, 3]', { filter })
  })

  it('path passed to filter and customToString', () => {
    function getPaths(value: unknown, lengthMaximum = Infinity) {
      const paths: string[] = []
      formatAny(value, {
        filter: path => {
          paths.push(path.join('.'))
          return path.length <= lengthMaximum
        },
      })
      return paths
    }

    expect(getPaths({ a: [1, { b: 2 }], c: { d: {} }, e: 3 })).toEqual([
      'a',
      'a.0',
      'a.1',
      'a.1.b',
      'c',
      'c.d',
      'e',
    ])
    const map = new Map<string, unknown>([
      ['k', { a: 1 }],
      ['l', 2],
    ])
    expect(getPaths([map, new Set([{ b: 1 }, 3]), 1])).toEqual([
      ...['0', '0.0', '0.0.a', '0.1'],
      ...['1', '1.0', '1.0.b', '1.1'],
      '2',
    ])
    // The filter leaves out every property of the error
    const error: Error & { code?: number } = new Error('msg')
    error.code = 5
    expect(getPaths([error, 1], 1)).toEqual(['0', '0.code', '1'])

    const paths: string[] = []
    formatAny(
      { a: [1], b: {} },
      {
        customToString: (_value, path) => {
          paths.push(path.join('.'))
          return null
        },
      },
    )
    expect(paths).toEqual(['', 'a', 'a.0', 'b'])

    // The path is the same after format has gone through the items of another value
    const pathsAfter: string[] = []
    formatAny([new Date(0)], {
      customToString: (value, path, format) => {
        if (value instanceof Date) {
          format({ a: [1] })
          pathsAfter.push(path.join('.'))
        }
        return null
      },
    })
    expect(pathsAfter).toEqual(['0'])
  })

  it('maxDepth', () => {
    test({ a: 1 }, 'Object', { maxDepth: 0 })
    test([1], 'Array', { maxDepth: 0 })
    test({ a: { b: 1 }, c: [1] }, '{a: Object, c: Array}', { maxDepth: 1 })
    test({ a: { b: 1 } }, '{a: Object}', { maxDepth: 1.9 })
    test(new Map([['a', { b: 1 }]]), 'Map [["a", Object]]', { maxDepth: 1 })
    test(new Set([[1]]), 'Set [Array]', { maxDepth: 1 })
  })

  it('maxStringLength', () => {
    test('abcdef', 'abc', { maxStringLength: 3 })
    test(['abcdef'], '["abc"]', { maxStringLength: 3 })
    test(/abcdef/u, '/ab', { maxStringLength: 3 })
    test(function func() {}, 'function', {
      maxStringLength: 8,
      expandFunctions: true,
    })
    test('abcdef', 'ab…', {
      maxStringLength: 3,
      truncateOptions: { appendEllipsis: true },
    })
  })

  it('Map and Set', () => {
    test(new Map(), 'Map []')
    test(
      new Map<unknown, unknown>([
        ['a', 1],
        [2, 'b'],
      ]),
      'Map [["a", 1], [2, "b"]]',
    )
    test(new Map([['a', new Map([['b', 1]])]]), 'Map [["a", Map [["b", 1]]]]')
    test(new Map([['a', { b: 1 }]]), 'Map [\n  ["a", {\n    b: 1\n  }]\n]', {
      pretty: true,
    })
    test(new Set(), 'Set []')
    test(new Set([1, 'a']), 'Set [1, "a"]')
    test(new Set([1, 2, 3]), 'Set [1, ...]', { maxItems: 1 })

    class Names extends Map<string, number> {}
    test(new Names([['a', 1]]), 'Names [["a", 1]]')
    class Ids extends Set<number> {}
    test(new Ids([1]), 'Ids [1]')
  })

  it('showObjectId', () => {
    const options = { showObjectId: true }
    const obj = { a: 1 }
    test(obj, `#${getObjectId(obj)} {a: 1}`, options)
    const arr = [1]
    test(arr, `#${getObjectId(arr)} [1]`, options)
    class Item {
      a = 1
    }
    const item = new Item()
    test(item, `Item#${getObjectId(item)} {a: 1}`, {
      ...options,
      expandClassInstances: true,
    })
    const map = new Map([['a', 1]])
    test(map, `Map#${getObjectId(map)} [["a", 1]]`, options)
    const set = new Set([1])
    test(set, `Set#${getObjectId(set)} [1]`, options)
    const bytes = new Uint8Array(2)
    test(bytes, `Uint8Array#${getObjectId(bytes)}[2]`, options)
    const error = new Error('msg')
    error.stack = 'Error: msg'
    test(error, `Error#${getObjectId(error)} Error: msg`, options)
  })

  it('showObjectId for values printed without their contents', () => {
    function func() {}
    test(func, `function func#${getObjectId(func)}`, {
      showObjectId: true,
    })

    const inner = { b: 1 }
    const outer = { a: inner }
    test(outer, `#${getObjectId(outer)} {a: #${getObjectId(inner)}}`, {
      showObjectId: true,
      maxDepth: 1,
    })

    class Item {
      a = 1
    }
    const item = new Item()
    test(item, `Item#${getObjectId(item)}`, {
      showObjectId: true,
    })
  })

  it('references', () => {
    const obj: Record<string, unknown> = { a: 1 }
    obj.self = obj
    const objId = getObjectId(obj)
    test(obj, `#${objId} {a: 1, self: #${objId}}`)

    const arr: unknown[] = [1]
    arr.push(arr)
    const arrId = getObjectId(arr)
    test(arr, `#${arrId} [1, Array#${arrId}]`)

    const shared = { b: 1 }
    const sharedId = getObjectId(shared)
    test({ x: shared, y: shared }, `{x: #${sharedId} {b: 1}, y: #${sharedId}}`)
    test([shared, [shared]], `[#${sharedId} {b: 1}, [#${sharedId}]]`)

    const map = new Map([['a', shared]])
    const mapId = getObjectId(map)
    test([map, map], `[Map#${mapId} [["a", {b: 1}]], Map#${mapId}]`)

    class Item {
      a = 1
    }
    const item = new Item()
    const itemId = getObjectId(item)
    test([item, item], `[Item#${itemId} {a: 1}, Item#${itemId}]`, {
      expandClassInstances: true,
    })

    // Only repeated objects show ids
    test(
      { x: { c: 1 }, y: shared, z: shared },
      `{x: {c: 1}, y: #${sharedId} {b: 1}, z: #${sharedId}}`,
    )

    const objNullPrototype: Record<string, unknown> = {
      __proto__: null,
      a: 'x',
    }
    objNullPrototype.self = objNullPrototype
    const objNullPrototypeId = getObjectId(objNullPrototype)
    test(
      objNullPrototype,
      `#${objNullPrototypeId} {a: "x", self: #${objNullPrototypeId}}`,
    )

    const nested = { __proto__: null, child: { __proto__: null, value: 1 } }
    test(nested, '{child: Object}', { maxDepth: 1 })

    // The first occurrence of shared is cut by maxDepth. It must show the id too
    test(
      [[shared], shared, shared],
      `[[#${sharedId}], #${sharedId} {b: 1}, #${sharedId}]`,
      { maxDepth: 2 },
    )

    test([item, item], `[Item#${itemId}, Item#${itemId}]`)
  })

  it('showArrayIndex', () => {
    test(['a', 'b'], '[0: "a", 1: "b"]', { showArrayIndex: true })
  })

  it('an object of a class shows its properties only with expandClassInstances', () => {
    class Item {
      value = 1
    }
    test(new Item(), 'Item')
    test([new Item()], '[Item]', { expandClassInstances: false })
    const options = { expandClassInstances: true }
    test(new Item(), 'Item {value: 1}', options)
    test([new Item()], '[Item {value: 1}]', options)
  })

  it('an object without a class name always shows its properties', () => {
    for (const expandClassInstances of [false, true]) {
      const options = { expandClassInstances }
      test({ constructor: 'x' }, '{constructor: "x"}', options)
      test(
        { constructor: { name: 'x' } },
        '{constructor: {name: "x"}}',
        options,
      )
      // A plain object of an iframe has such a prototype too
      test(Object.create({ a: 1 }), '{a: 1}', options)
      test(Object.create({ __proto__: null }), '{}', options)
      const obj = new (class {
        a = 1
      })()
      test(obj, '{a: 1}', options)
    }
  })

  it('a function shows its source only with expandFunctions', () => {
    function func() {}
    test(func, 'function func')
    test(() => {}, 'function anonymous')
    test({ func }, '{func: function func}', { expandFunctions: false })
    const options = { expandFunctions: true }
    test(func, String(func), options)
    test({ func }, `{func: ${String(func)}}`, options)
  })

  it('customToString', () => {
    test({ a: new Date(0), b: 1 }, '{a: DATE, b: 1}', {
      customToString: value => (value instanceof Date ? 'DATE' : null),
    })
    test(1, 'ONE', { customToString: value => (value === 1 ? 'ONE' : null) })

    class Box {
      readonly values: unknown[]
      constructor(...values: unknown[]) {
        this.values = values
      }
    }
    const options: FormatAnyOptions = {
      customToString: (value, _path, format) =>
        value instanceof Box
          ? `Box(${value.values.map(format).join(', ')})`
          : null,
    }
    test(new Box('x'), 'Box(x)', options)
    test({ a: new Box({ b: 'x' }) }, '{a: Box({b: "x"})}', options)
    // Only a string inside an object has quotes, whatever was formatted before it
    test(new Box({ b: 'x' }, 'y'), 'Box({b: "x"}, y)', options)
    test(1, '1', options)
    test('x', 'x', options)
  })

  it('special objects', () => {
    test(/a/gu, '/a/gu')
    test(new Date(NaN), 'Invalid Date')
    test(new Uint8Array(2), 'Uint8Array[2]')
    test(new ArrayBuffer(3), 'ArrayBuffer[3]')
    test(
      {
        get a() {
          throw new Error('fail')
        },
      },
      '{a: "Error: fail"}',
    )
    test(
      {
        get a() {
          throw 'fail'
        },
      },
      '{a: "Error: fail"}',
    )
  })

  /* eslint-disable no-new-wrappers, sonarjs/no-primitive-wrappers -- The test needs exactly these objects */
  it('objects of Number, String, and Boolean show their value', () => {
    for (const expandClassInstances of [false, true]) {
      const options = { expandClassInstances }
      test(new Number(1), 'Number(1)', options)
      test([new String('a')], '[String("a")]', options)
      test(new Boolean(false), 'Boolean(false)', options)
    }
    const zero = new Number(0)
    const id = getObjectId(zero)
    test(
      [zero, zero, new Number(0)],
      `[Number#${id}(0), Number#${id}, Number(0)]`,
    )
    test([zero], '[Number]', { maxDepth: 1 })
  })
  /* eslint-enable no-new-wrappers, sonarjs/no-primitive-wrappers */

  it('error text', () => {
    const error = new Error('msg')
    error.stack = 'Error: msg\n    at a\n    at b'
    test(error, 'Error: msg\n    at a\n    at b')
    test({ e: error }, '{e: Error: msg\n    at a\n    at b}')
    test({ e: error }, '{\n  e: Error: msg\n      at a\n      at b\n}', {
      pretty: true,
    })
    test(new Error('abcdef'), 'Error: a', { maxStringLength: 8 })

    const errorNoStack = new Error('msg')
    errorNoStack.stack = ''
    test(errorNoStack, 'Error: msg')
    // Error.prepareStackTrace of V8 can give any value
    errorNoStack.stack = [] as unknown as string
    test(errorNoStack, 'Error: msg')

    const errorFramesOnly = new Error('msg')
    errorFramesOnly.stack = '@http://a:1:1\n@http://b:2:2'
    test(errorFramesOnly, 'Error: msg\n@http://a:1:1\n@http://b:2:2')
  })

  describe('error properties', () => {
    type ErrorWithProps = Error & { code?: number; data?: unknown }

    function createError(
      message: string,
      options?: ErrorOptions,
    ): ErrorWithProps {
      const error = new Error(message, options)
      error.stack = `Error: ${message}`
      return error
    }

    it('custom properties', () => {
      const error = createError('msg')
      error.code = 5
      error.data = { a: 'x' }
      test(error, 'Error: msg {code: 5, data: {a: "x"}}')
      test(error, 'Error: msg {\n  code: 5,\n  data: {\n    a: "x"\n  }\n}', {
        pretty: true,
      })
      test(error, 'Error: msg {code: 5, ...}', { maxItems: 1 })
      test(error, 'Error: msg {...}', { maxItems: 0 })
      test(error, 'Error: msg {code: 5}', {
        filter: path => path[0] !== 'data',
      })

      class Item {
        a = 1
      }
      error.data = new Item()
      test(error, 'Error: msg {code: 5, data: Item}')
    })

    it('properties are not printed at maxDepth', () => {
      const error = createError('msg')
      error.code = 5
      test(error, 'Error: msg', { maxDepth: 0 })
      test({ e: error }, '{e: Error: msg}', { maxDepth: 1 })
    })

    it('name, message and stack are not printed as properties', () => {
      const error = createError('msg')
      error.name = 'Custom'
      error.stack = 'Custom: msg'
      test(error, 'Custom: msg')

      class ErrorWithFields extends Error {
        override name = 'Custom'
        override message = 'msg'
        override stack = 'Custom: msg'
      }
      test(new ErrorWithFields(), 'Custom: msg')
    })

    it('cause and errors', () => {
      const cause = createError('inner')
      test(
        createError('outer', { cause }),
        'Error: outer {cause: Error: inner}',
      )
      test(
        createError('outer', { cause: createError('middle', { cause }) }),
        'Error: outer {cause: Error: middle {cause: Error: inner}}',
      )
      test(
        createError('outer', { cause: 'text' }),
        'Error: outer {cause: "text"}',
      )

      const errorCauseAssigned = createError('outer')
      errorCauseAssigned.cause = 1
      test(errorCauseAssigned, 'Error: outer {cause: 1}')

      const aggregate = new AggregateError([cause], 'many')
      aggregate.stack = 'AggregateError: many'
      test(aggregate, 'AggregateError: many {errors: [Error: inner]}')

      const errorWithCode = createError('outer', { cause })
      errorWithCode.code = 5
      test(errorWithCode, 'Error: outer {code: 5, cause: Error: inner}')
    })

    it('inherited properties are printed, except those of DOMException', () => {
      const property = { value: 5, enumerable: true }
      class ErrorOfLibrary extends Error {}
      Object.defineProperty(ErrorOfLibrary.prototype, 'detail', property)
      expect(formatAny(new ErrorOfLibrary('msg'))).toMatch(/\{detail: 5\}$/u)
      // Browsers have such classes too. For example, an OverconstrainedError has the property constraint
      class ErrorOfBrowser extends DOMException {}
      Object.defineProperty(ErrorOfBrowser.prototype, 'detail', property)
      expect(formatAny(new ErrorOfBrowser('msg'))).toMatch(/\{detail: 5\}$/u)

      // The error of an aborted fetch. It inherits 25 constants, such as INDEX_SIZE_ERR
      const text = formatAny(new DOMException('msg', 'AbortError'))
      expect(text).toMatch(/^AbortError: msg/u)
      expect(text).not.toContain('{')
    })

    it('references', () => {
      const error = createError('self')
      error.cause = error
      const id = getObjectId(error)
      test(error, `Error#${id} Error: self {cause: Error#${id}}`)

      const shared = createError('shared')
      const sharedId = getObjectId(shared)
      test(
        { x: shared, y: shared },
        `{x: Error#${sharedId} Error: shared, y: Error#${sharedId}}`,
      )
    })
  })

  it('negative year does not throw', () => {
    test(new Date('-000001-06-15T00:00:00.000Z'), '-000001-06-15T00:00:00.000Z')
    test(
      [new Date('-000001-06-15T00:00:00.000Z')],
      '[-000001-06-15T00:00:00.000Z]',
    )
    const dateYearZero = new Date('0000-06-15T00:00:00.000Z')
    test(dateYearZero, formatDate(dateYearZero))
  })

  it('errors', () => {
    expect(() => formatAny({}, { maxDepth: -1 })).toThrow(
      '[formatAny] maxDepth (-1) should be >= 0',
    )
    expect(() => formatAny({}, { maxDepth: NaN })).toThrow('maxDepth (NaN)')
    expect(() => formatAny([], { maxItems: -1 })).toThrow(
      '[formatAny] maxItems (-1) should be >= 0',
    )
    expect(() => formatAny([], { maxItems: NaN })).toThrow('maxItems (NaN)')
    expect(() => formatAny('abc', { maxStringLength: -1 })).toThrow(
      '[truncateString] maxLength (-1) should be >= 0',
    )
  })
})
