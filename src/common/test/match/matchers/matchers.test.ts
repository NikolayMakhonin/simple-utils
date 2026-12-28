import { describe, it, expect } from 'vitest'
import { ValueState } from 'src/common/async/value-state/ValueState'
import { expectedToString } from '../helpers'
import { match } from '../match'
import type { Matcher } from '../Matcher'
import { matchResultToString } from '../report'
import {
  matchAnd,
  matchAndPipe,
  matchAny,
  matchArray,
  matchArrayBuffer,
  matchArrayIncludes,
  matchArrayItem,
  matchArrayLength,
  matchArrayWith,
  matchBoolean,
  matchConstructor,
  matchConvert,
  matchCustom,
  matchDeep,
  matchEnum,
  matchFloat,
  matchIn,
  matchInstanceOf,
  matchInt,
  matchIntDate,
  matchIs,
  matchIsNonStrict,
  matchNever,
  matchNot,
  matchNotNullish,
  matchNullish,
  matchNumber,
  matchObject,
  matchObjectEntries,
  matchObjectEntry,
  matchObjectKey,
  matchObjectKeys,
  matchObjectKeysNotNull,
  matchObjectKeyValue,
  matchObjectPartial,
  matchObjectValue,
  matchObjectValues,
  matchObjectWith,
  matchOptional,
  matchOr,
  matchOrPipe,
  matchRange,
  matchRangeDate,
  matchRef,
  matchString,
  matchStringLength,
  matchTypeOf,
  matchUuid,
  matchValueState,
  type MatchRangeOptions,
} from './matchers'
import { MatcherArray } from './MatcherArray'
import { MatcherFew } from './MatcherFew'
import type { MatcherNumberArgs } from './MatcherNumber'
import { MatcherObjectEntry } from './MatcherObjectEntry'
import type { MatchStringPattern } from './MatcherString'

describe('matchDeep', () => {
  function test(actual: unknown, expected: unknown, result: boolean) {
    expect(match(actual, matchDeep(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, true)
    test(undefined, null, true)
    test(1, 1, true)
    test(1, 2, false)
    test([], [], true)
    test([1, [2]], [1, [2]], true)
    test([1, [2]], [1, [3]], false)
    test({}, {}, true)
    test({ a: { b: 1 } }, { a: { b: 1 } }, true)
    test({ a: { b: 1 } }, { a: { b: 2 } }, false)
    test({ a: 1 }, {}, false)
    test({}, { a: 1 }, false)
  })

  it('class instances are compared by identity', () => {
    const date = new Date(1)
    test(date, date, true)
    test(new Date(1), new Date(1), false)
  })

  it('constructor and __proto__ keys', () => {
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
    test(JSON.parse('{"__proto__": 1}'), JSON.parse('{"__proto__": 1}'), true)
    test(JSON.parse('{"__proto__": 1}'), JSON.parse('{"__proto__": 2}'), false)
    test(JSON.parse('{"__proto__": 1}'), {}, false)
  })

  it('objects without prototype', () => {
    function create(value: number) {
      return { __proto__: null, a: value }
    }
    test(create(1), create(1), true)
    test(create(1), create(2), false)
    test({ a: 1 }, create(1), true)
  })

  it('__proto__ key of expected stays a key, not the prototype', () => {
    test({}, JSON.parse('{"__proto__": {"polluted": 1}}'), false)
    test({ polluted: 1 }, JSON.parse('{"__proto__": {"polluted": 1}}'), false)
  })

  it('missing __proto__ key of actual is undefined, not its prototype', () => {
    test({}, JSON.parse('{"__proto__": {}}'), false)
    test({}, JSON.parse('{"__proto__": null}'), true)
    test(JSON.parse('{"__proto__": {}}'), JSON.parse('{"__proto__": {}}'), true)
  })

  it('null and undefined match each other at every place', () => {
    test({ a: null }, { a: undefined }, true)
    test({}, { a: null }, true)
    test([undefined], [null], true)
    test([0], [null], false)
    const arrayWithHole: unknown[] = []
    arrayWithHole.length = 1
    test([null], arrayWithHole, true)
  })

  it('a matcher can stand at every place', () => {
    test(1, matchInt(), true)
    test({ a: [1, 2] }, { a: [matchInt(), 2] }, true)
    test({ a: ['1', 2] }, { a: [matchInt(), 2] }, false)
  })

  it('ValueState is compared by its properties', () => {
    const state = new ValueState({ value: { a: 1 }, hasValue: true })
    test(state, new ValueState({ value: { a: 1 }, hasValue: true }), true)
    test(state, new ValueState({ value: { a: 2 }, hasValue: true }), false)
    test(state, new ValueState({ value: { a: 1 }, hasValue: false }), false)
    const stateError = new ValueState({ error: { code: 1 } })
    test(stateError, new ValueState({ error: { code: 1 } }), true)
    test(stateError, new ValueState({ error: { code: 2 } }), false)
    test(new ValueState({ error: null }), new ValueState({}), true)
  })

  it('toExpected replaces a value by its key, and gets no matcher', () => {
    const keys: unknown[] = []
    const matcher = matchDeep(
      { a: 1, b: [2, { c: 3 }], d: matchInt() },
      (value, key) => {
        keys.push(key)
        return key === 'c' ? matchString() : value
      },
    )
    expect(keys).toEqual([null, 'a', 'b', 0, 1, 'c'])
    function testReplaced(value: unknown, result: boolean) {
      const actual = { a: 1, b: [2, { c: value }], d: 4 }
      expect(match(actual, matcher).result).toBe(result)
    }
    testReplaced('x', true)
    testReplaced(3, false)
  })

  it('toExpected also gets the values inside the value that it has given', () => {
    const calls: unknown[] = []
    matchDeep(1, (value, key) => {
      calls.push([key, value])
      return key === null ? { a: value } : value
    })
    expect(calls).toEqual([
      [null, 1],
      ['a', 1],
    ])
  })

  it('null as the result of toExpected stands for a missing value', () => {
    const matcher = matchDeep({ a: 1 }, (value, key) =>
      key === 'a' ? null : value,
    )
    expect(match({ a: undefined }, matcher).result).toBe(true)
    expect(match({ a: 1 }, matcher).result).toBe(false)
  })
})

describe('matchUuid', () => {
  function test(actual: unknown, result: boolean) {
    expect(match(actual, matchUuid()).result).toBe(result)
  }

  it('base', () => {
    test(null, false)
    test('', false)
    test('00000000-0000-0000-0000-000000000000', true)
    test('0123abcd-4567-89EF-abcd-0123456789ef', true)
    test('0123456789abcdefABCDEF0123456789', true)
  })

  it('the whole string must be a uuid', () => {
    test('00000000-0000-0000-0000-000000000000 ', false)
    test(' 00000000-0000-0000-0000-000000000000', false)
    test('0123456789abcdef0123456789abcdef ', false)
    test(' 0123456789abcdef0123456789abcdef', false)
  })

  it('dashes must separate groups of 8, 4, 4, 4, and 12 hex digits', () => {
    test('-'.repeat(36), false)
    test('0'.repeat(36), false)
    test('0000000-00000-0000-0000-000000000000', false)
    test('0000000g-0000-0000-0000-000000000000', false)
    test('0123456789abcdef0123456789abcdeg', false)
  })
})

// The objects that TypeScript emits for enums, where a numeric member also maps its value back to its name. The test
// writes them out, because erasableSyntaxOnly of tsconfig.new.json rejects the syntax of enum
const NumericEnum = { A: 0, '0': 'A', B: 1, '1': 'B' }
const StringEnum = { A: 'a', B: 'b' }

describe('matchEnum', () => {
  function test(
    enumObject: Record<string, unknown>,
    actual: unknown,
    result: boolean,
  ) {
    expect(match(actual, matchEnum(enumObject)).result).toBe(result)
  }

  it('base', () => {
    test({}, undefined, false)
    test({ a: 1 }, 1, true)
    test({ a: 1 }, 2, false)
    test({ a: 1 }, 'a', false)
    test(NumericEnum, NumericEnum.A, true)
    test(NumericEnum, NumericEnum.B, true)
    test(NumericEnum, 2, false)
    test(StringEnum, StringEnum.A, true)
    test(StringEnum, 'A', false)
  })

  it('names of numeric enum members do not match', () => {
    test(NumericEnum, 'A', false)
    test(NumericEnum, 'B', false)
  })
})

describe('matchArrayBuffer', () => {
  function test(
    actual: unknown,
    expected: null | { readonly byteLength: number } | string,
    result: boolean,
  ) {
    expect(match(actual, matchArrayBuffer(expected)).result).toBe(result)
  }

  function createBuffer(...bytes: number[]): ArrayBuffer {
    return new Uint8Array(bytes).buffer
  }

  it('base', () => {
    test(null, null, false)
    test({}, null, false)
    test(createBuffer(), null, true)
    test(createBuffer(1), null, true)
    test(createBuffer(), createBuffer(), true)
    test(createBuffer(1), createBuffer(), false)
    test(createBuffer(1), createBuffer(1), true)
    test(createBuffer(1, 2), createBuffer(1, 3), false)
  })

  it('views are compared by the bytes of their range', () => {
    const buffer = createBuffer(1, 2, 3, 4)
    test(new Uint8Array([1, 2]), createBuffer(1, 2), true)
    test(createBuffer(1, 2), new Uint8Array([1, 2]), true)
    test(new Uint8Array([1, 2]), new Uint8Array([1, 3]), false)
    test(new Uint8Array(buffer, 1, 2), createBuffer(2, 3), true)
    test(new DataView(buffer, 2), createBuffer(3, 4), true)
    test(new Uint16Array(buffer), buffer, true)
    test(new Uint16Array(buffer), createBuffer(1, 2, 3, 5), false)
  })

  it('a string is compared by its UTF-8 bytes', () => {
    test(createBuffer(0x61, 0x62), 'ab', true)
    test(new Uint8Array([0x61, 0x62]), 'ab', true)
    test(new Uint8Array([0x61, 0x63]), 'ab', false)
    test(new Uint8Array([0xc3, 0xa9]), 'é', true)
  })

  it('a value that has no text is a mismatch, not an error of the matcher', () => {
    test(Symbol('x'), null, false)
    test(Object.create(null), null, false)
  })

  it('the reasons', () => {
    function testCause(actual: unknown, cause: string) {
      const expected = new Uint8Array([1, 2])
      expect(match(actual, matchArrayBuffer(expected)).cause).toBe(cause)
    }
    testCause('12', 'Expected array buffer')
    testCause(createBuffer(1), 'Expected array buffer length to be 2, got 1')
    testCause(createBuffer(1, 3), 'Expected array buffer byte 1 to be 2, got 3')
  })
})

describe('matchNumber', () => {
  function test(
    actual: unknown,
    args: MatcherNumberArgs | null,
    result: boolean,
  ) {
    expect(match(actual, matchNumber(args)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test('1', null, false)
    test(1, null, true)
    test(1.5, null, false)
    test(NaN, null, false)
    test(Infinity, null, false)
    test(1, { float: false }, true)
    test(1.5, { float: false }, false)
    test(1.5, { float: true }, true)
    test(0, { min: 0, max: 1 }, true)
    test(-1, { min: 0 }, false)
    test(2, { max: 1 }, false)
  })

  it('allowNaN and allowInfinity', () => {
    test(NaN, {}, false)
    test(NaN, { allowNaN: true }, true)
    test(NaN, { allowInfinity: true }, false)
    test(Infinity, {}, false)
    test(Infinity, { allowInfinity: true }, true)
    test(-Infinity, { allowInfinity: true, min: 0 }, false)
    test(Infinity, { allowNaN: true }, false)
  })

  it('a bound of NaN rejects every number', () => {
    test(5, { min: NaN }, false)
    test(5, { max: NaN }, false)
  })

  it('NaN with allowNaN matches also outside of the bounds, but an infinite number does not', () => {
    test(NaN, { allowNaN: true, min: 0, max: 1 }, true)
    test(Infinity, { allowInfinity: true, max: 1 }, false)
  })

  it('the reasons', () => {
    function testCause(
      actual: number,
      args: null | MatcherNumberArgs,
      cause: string,
    ) {
      expect(match(actual, matchNumber(args)).cause).toBe(cause)
    }
    testCause(NaN, null, 'Expected number, got NaN')
    testCause(-Infinity, null, 'Expected finite number, got -Infinity')
    testCause(1.5, null, 'Expected integer, got 1.5')
    testCause(1, { min: 2 }, 'Expected number to be >= 2, got 1')
    testCause(3, { max: 2 }, 'Expected number to be <= 2, got 3')
  })
})

describe('names of matchers in a report', () => {
  function test(matcher: unknown, name: string) {
    expect(expectedToString(matcher)).toBe(name)
  }

  it('without a name of its own, a matcher tells its kind and what it expects', () => {
    test(matchAny(), 'any')
    test(matchNever(), 'never')
    test(matchArray(), 'array')
    test(matchArray([1, matchInt()]), 'array equals [1, number]')
    test(matchArrayIncludes([1]), 'array includes [1]')
    test(matchArrayItem(null, matchInt()), 'array item(number)')
    test(matchObject(), 'object')
    test(matchObject({ a: 1 }), 'object equals {a: 1}')
    test(matchObjectPartial({ a: 1 }), 'object includes {a: 1}')
    test(new MatcherObjectEntry(), 'object entry')
    test(matchObjectEntry(matchAny()), 'object entry(any)')
    test(matchOr<number>(1, 2), 'or [1, 2]')
    test(matchAnd<number>(1, 2), 'and [1, 2]')
    test(matchNot(1), 'not(1)')
    test(matchIs('a'), 'is("a")')
    test(matchIsNonStrict(null), 'isNonStrict(null)')
    test(matchIn([1, 2]), 'in(Set [1, 2])')
    test(matchInstanceOf(Date), 'instanceOf(Date)')
    test(matchNumber(), 'number')
    test(matchNumber({ min: 1 }), 'number({min: 1})')
    test(matchString(), 'string')
    test(matchString(/a/u), 'string(/a/u)')
    test(matchRef(), 'ref')
    test(matchTypeOf('string'), 'typeof("string")')
    test(matchBoolean(), 'boolean')
    test(matchConstructor(Date), 'constructor(Date)')
    test(matchNullish(), 'nullish')
    test(matchNotNullish(), 'not(nullish)')
    test(matchArrayLength(2), 'array length(2)')
    test(matchStringLength({ max: 2 }), 'string length(number({max: 2}))')
    test(matchObjectKeys(matchAny()), 'object keys(any)')
    test(matchObjectKeysNotNull(matchAny()), 'object keys not null(any)')
    test(matchObjectValues(matchAny()), 'object values(any)')
    test(matchObjectEntries(matchAny()), 'object entries(any)')
    test(matchRange({ from: { min: 1 } }), 'range [number({min: 1}), number]')
    test(matchNever('nothing'), 'nothing')
    test(matchIntDate(), 'int date')
    test(matchRangeDate(), 'range date')
    test(matchUuid(), 'uuid')
    test(matchArrayBuffer(), 'array buffer')
    test(matchDeep(1).name('one'), 'one')
    test(matchDeep({ a: [1, 'b'] }), 'object equals {a: array equals [1, "b"]}')
    test(
      matchCustom(null, () => true),
      'custom',
    )
    test(
      matchConvert(null, o => o, 1),
      'convert',
    )
  })
})

describe('the reason for a value of a wrong type', () => {
  function test(actual: unknown, matcher: unknown, cause: string) {
    expect(match(actual, matcher).cause).toBe(cause)
  }

  it('names the expected type and the actual one', () => {
    test(undefined, matchNumber(), 'Expected number, got undefined')
    test(null, matchNumber(), 'Expected number, got null')
    test('1', matchNumber(), 'Expected number, got string')
    test('true', matchBoolean(), 'Expected boolean, got string')
    test([], matchString(), 'Expected string, got array')
    test({}, matchArray(), 'Expected array, got object')
    test(1, matchArrayItem(null, 1), 'Expected array, got number')
    test([], matchObject(), 'Expected object, got array')
    test(null, matchObjectEntry(matchAny()), 'Expected object, got null')
  })
})

describe('matchString', () => {
  function test(
    actual: unknown,
    pattern: MatchStringPattern | null,
    result: boolean,
  ) {
    expect(match(actual, matchString(pattern)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test(1, null, false)
    test('', null, true)
    test('ab', /b/u, true)
    test('ab', /c/u, false)
    function isAb(text: string) {
      return text === 'ab'
    }
    test('ab', isAb, true)
    test('abc', isAb, false)
  })

  it('the reason names the pattern, which the name of the matcher can hide', () => {
    const matcher = matchString(/c/u).name('Id')
    expect(match('ab', matcher).cause).toBe('Expected string to match /c/u')
  })

  it('flags g and y do not change the result of the next call', () => {
    const patternGlobal = /a/gu
    const matcherGlobal = matchString(patternGlobal)
    expect(match('a', matcherGlobal).result).toBe(true)
    expect(match('a', matcherGlobal).result).toBe(true)
    expect(patternGlobal.lastIndex).toBe(0)
    const matcherSticky = matchString(/a/uy)
    expect(match('ab', matcherSticky).result).toBe(true)
    expect(match('ab', matcherSticky).result).toBe(true)
    expect(match('ba', matcherSticky).result).toBe(false)
  })
})

describe('matchArray', () => {
  function test(actual: unknown, expected: unknown[] | null, result: boolean) {
    expect(match(actual, matchArray(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test({}, null, false)
    test([], null, true)
    test([], [], true)
    test([1], [], false)
    test([1], [1], true)
    test([1, 2], [1, 3], false)
  })

  it('an array among the expected items matches only itself, so it needs a matcher', () => {
    const item = [1]
    test([item], [item], true)
    test([[1]], [[1]], false)
    test([[1]], [matchArray([1])], true)
  })

  it('a wrong length is the reason, without a comparison of the items', () => {
    const { cause, nested } = match([1, 2], matchArray([1]))
    expect(cause).toBe('Expected array length to be 1, got 2')
    expect(nested).toBeUndefined()
  })

  it('the result holds one nested result for each item', () => {
    expect(match([1, 2], matchArray([1, 2])).nested).toHaveLength(2)
  })

  it('errors', () => {
    const matcher = new MatcherArray<number[]>({
      expected: [1],
      matchType: 'other' as 'equals',
    })
    expect(() => match([1], matcher)).toThrow('Unknown matchType "other"')
  })
})

describe('matchArrayIncludes', () => {
  function test(actual: unknown, expected: unknown[], result: boolean) {
    expect(match(actual, matchArrayIncludes(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, [], false)
    test([], [], true)
    test([1], [], true)
    test([1, 2], [2], true)
    test([1, 2], [2, 1], true)
    test([1, 2], [1, 3], false)
    test([], [1], false)
    test([1], [undefined], false)
    test([1, undefined], [undefined], true)
  })

  it('one item does for several expected ones', () => {
    test([1], [1, 1], true)
  })

  it('an expected item that is not found', () => {
    const { nested } = match([1, 2], matchArrayIncludes([2, 3]))
    expect(nested).toEqual([
      {
        actualKey: undefined,
        expectedKey: 1,
        result: {
          actual: [1, 2],
          expected: 3,
          result: false,
          cause: 'No item matches',
        },
      },
    ])
  })
})

describe('matchArrayItem', () => {
  function test(
    actual: unknown[],
    expectedLength: null | number,
    result: boolean,
  ) {
    const matcher = matchArrayItem<unknown>(expectedLength, matchInt())
    expect(match(actual, matcher).result).toBe(result)
  }

  it('base', () => {
    test([], null, true)
    test([1, 2], null, true)
    test([1, 'a'], null, false)
    test([1, 2], 2, true)
    test([1, 2], 3, false)
  })
})

describe('matchObject', () => {
  function test(actual: unknown, expected: null | object, result: boolean) {
    expect(match(actual, matchObject(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, false)
    test([], null, false)
    test({}, null, true)
    test({ a: 1 }, null, true)
    test({}, {}, true)
    test({ a: 1 }, { a: 1 }, true)
    test({ a: 1 }, { a: 2 }, false)
    test({ a: 1 }, { a: 1, b: 2 }, false)
  })

  it('a missing property counts as undefined', () => {
    test({}, { a: undefined }, true)
    test({ a: undefined }, {}, false)
  })

  it('an extra property is a mismatch, except for matchObjectPartial', () => {
    const { nested } = match<unknown>({ a: 1, b: 2 }, matchObject({ a: 1 }))
    expect(nested).toEqual([
      {
        actualKey: 'b',
        expectedKey: 'b',
        result: {
          actual: 2,
          expected: undefined,
          result: false,
          cause: 'Unexpected key',
        },
      },
    ])
    const matcher = matchObjectPartial<unknown>({ a: 1 })
    expect(match({ a: 1, b: 2 }, matcher).result).toBe(true)
    expect(match({ a: 2, b: 2 }, matcher).result).toBe(false)
  })

  it('an inherited property can be expected, and is no extra one', () => {
    test(new Map([[1, 2]]), { size: 1 }, true)
    test(Object.create({ a: 1 }), {}, true)
  })

  it('a property that the expected object inherits is not expected', () => {
    test({}, Object.create({ a: 1 }) as object, true)
  })
})

describe('matchObjectEntry', () => {
  function test(actual: object, expected: unknown, result: boolean) {
    const matcher = matchObjectEntry(expected as Matcher<never>)
    expect(match(actual, matcher).result).toBe(result)
  }

  it('base', () => {
    const matcher = matchArray(['a', matchInt()])
    test([], matcher, false)
    test({}, matcher, true)
    test({ a: 1 }, matcher, true)
    test({ b: 1 }, matcher, false)
    test({ a: '1' }, matcher, false)
    test({ a: 1 }, null, true)
  })

  it('an inherited property does not count', () => {
    test(Object.create({ b: 1 }) as object, matchArray(['a', 1]), true)
  })
})

describe('maxReportItems', () => {
  function test(
    actual: number[],
    maxReportItems: null | number,
    cause: undefined | string,
    nestedCount: number,
  ) {
    const expected = actual.map(() => 1)
    const matcher = matchArray(expected).set({ maxReportItems })
    const result = match(actual, matcher)
    expect(result.cause).toBe(cause)
    expect(result.nested).toHaveLength(nestedCount)
  }

  it('limits the nested results, and the reason tells that there are more', () => {
    const mismatches = Array.from({ length: 11 }, () => 0)
    test(mismatches.slice(1), null, undefined, 10)
    test(
      mismatches,
      null,
      'More than 10 mismatches, only the first 10 are shown',
      10,
    )
    test([0, 0, 0], 2, 'More than 2 mismatches, only the first 2 are shown', 2)
    test([0], 0, 'More than 0 mismatches, only the first 0 are shown', 0)
  })

  it('only the mismatches count if there are any, and else the matches', () => {
    test([1, 1, 0, 1, 0], null, undefined, 2)
    test([1, 1, 1], 2, undefined, 2)
  })
})

describe('matchRef', () => {
  it('base', () => {
    const ref = matchRef<unknown>()
    ref.expected = 1
    expect(match(1, ref).result).toBe(true)
    expect(match(2, ref).result).toBe(false)
    ref.expected = undefined
    expect(match(undefined, ref).result).toBe(true)
  })

  it('expected can hold the matcher itself', () => {
    const ref = matchRef<unknown>()
    ref.expected = matchObject({ value: matchInt(), next: matchOptional(ref) })
    expect(match({ value: 1, next: { value: 2 } }, ref).result).toBe(true)
    expect(match({ value: 1, next: { value: 'a' } }, ref).result).toBe(false)
  })

  it('under another name, it has the same expected value, whenever this is set', () => {
    const ref = matchRef<unknown>()
    const refNamed = ref.name('Tree')
    expect(refNamed.toString()).toBe('Tree')
    expect(() => match(1, refNamed)).toThrow('expected is not set')
    ref.expected = 1
    expect(match(1, refNamed).result).toBe(true)
    refNamed.expected = 2
    expect(ref.expected).toBe(2)
  })

  it('without expected, match and a read of it throw', () => {
    const ref = matchRef()
    expect(() => match(undefined, ref)).toThrow('expected is not set')
    expect(() => ref.expected).toThrow('expected is not set')
  })
})

describe('matchInstanceOf', () => {
  function getCause(actual: unknown) {
    return match(actual, matchInstanceOf(Date)).cause
  }

  it('a mismatch names the class, also for a symbol', () => {
    expect(getCause({})).toBe('Expected instance of Date')
    expect(getCause(Symbol('x'))).toBe('Expected instance of Date')
  })
})

describe('matchConstructor', () => {
  function test(actual: unknown, result: boolean) {
    expect(match(actual, matchConstructor(Date)).result).toBe(result)
  }

  it('base', () => {
    test(new Date(1), true)
    test({}, false)
    test(null, false)
    test(undefined, false)
  })

  it('the reason names the class', () => {
    expect(match<unknown>({}, matchConstructor(Date)).cause).toBe(
      'Expected constructor Date',
    )
  })

  it('only matchInstanceOf matches an object of a subclass', () => {
    expect(match(new TypeError(), matchInstanceOf(Error)).result).toBe(true)
    expect(match(new TypeError(), matchConstructor(Error)).result).toBe(false)
  })

  it('only matchConstructor matches a primitive', () => {
    expect(match('a', matchInstanceOf<unknown>(String)).result).toBe(false)
    expect(match('a', matchConstructor<unknown>(String)).result).toBe(true)
  })

  it('an abstract class', () => {
    abstract class Shape {
      abstract area: number
    }
    class Circle extends Shape {
      area = 1
    }
    expect(match(new Circle(), matchInstanceOf(Shape)).result).toBe(true)
    expect(match(new Circle(), matchConstructor(Shape)).result).toBe(false)
  })
})

describe('matchIs', () => {
  it('NaN matches NaN in both modes, and -0 matches 0', () => {
    expect(match(NaN, matchIs(NaN)).result).toBe(true)
    expect(match(NaN, matchIsNonStrict(NaN)).result).toBe(true)
    expect(match(-0, matchIs(0)).result).toBe(true)
  })

  it('only matchIsNonStrict compares by ==', () => {
    function test(actual: unknown, expected: unknown, nonStrict: boolean) {
      expect(match(actual, matchIs(expected)).result).toBe(false)
      const { result } = match(actual, matchIsNonStrict(expected))
      expect(result).toBe(nonStrict)
    }
    test(undefined, null, true)
    test('1', 1, true)
    test('1', 2, false)
    test(0, null, false)
  })

  it('an object with the same content is a mismatch with a reason', () => {
    const cause =
      'An object matches only itself, not another one with the same content'
    expect(match({ a: 1 }, matchIs({ a: 1 })).cause).toBe(cause)
    expect(match({ a: 1 }, matchIsNonStrict({ a: 1 })).cause).toBe(cause)
    const obj = { a: 1 }
    expect(match(obj, matchIs(obj)).result).toBe(true)
  })
})

describe('matchIn', () => {
  it('base', () => {
    function test(
      actual: unknown,
      expected: Iterable<unknown>,
      result: boolean,
    ) {
      expect(match(actual, matchIn(expected)).result).toBe(result)
    }
    test(undefined, [], false)
    test(1, [1, 2], true)
    test(3, [1, 2], false)
    test('1', [1, 2], false)
    test(NaN, new Set([NaN]), true)
    test('a', 'ab', true)
  })
})

describe('matchNot', () => {
  it('base', () => {
    expect(match(1, matchNot(1)).result).toBe(false)
    expect(match(1, matchNot(2)).result).toBe(true)
    expect(match(1, matchNot(matchNot(1))).result).toBe(true)
  })
})

describe('matchCustom', () => {
  it('a function', () => {
    const matcher = matchCustom<number>('custom', o =>
      o > 1 ? true : 'too small',
    )
    expect(match(2, matcher).result).toBe(true)
    expect(match(1, matcher).cause).toBe('too small')
  })

  it('a matcher gives its results under another name, and keeps its own', () => {
    const matcherSmall = matchInt({ max: 3 })
    const matcher = matchCustom('small', matcherSmall)
    expect(match(3, matcher).result).toBe(true)
    expect(match(4, matcher).cause).toBe('Expected number to be <= 3, got 4')
    expect(matcher.toString()).toBe('small')
    expect(matcherSmall.toString()).toBe('number({max: 3})')
  })
})

describe('matchAny and matchNever', () => {
  it('base', () => {
    expect(match(undefined, matchAny()).result).toBe(true)
    expect(match(undefined, matchNever()).result).toBe(false)
  })
})

describe('matchConvert', () => {
  it('base', () => {
    const matcher = matchConvert('first', (o: number[]) => o[0], 1)
    expect(match([1, 2], matcher).result).toBe(true)
    expect(match([2, 1], matcher)).toMatchObject({
      result: false,
      nested: [{ result: { actual: 2, expected: 1, result: false } }],
    })
  })

  it('an error of the function is thrown, unless the type is checked first', () => {
    const matcher = matchConvert('first', (o: number[]) => o[0], 1)
    expect(() => match<unknown>(null, matcher)).toThrow(TypeError)
    expect(match<unknown>(null, matchArrayWith(matcher)).cause).toBe(
      'Expected array, got null',
    )
  })
})

describe('matchArrayWith and matchObjectWith', () => {
  it('the matcher gets only values of the right type', () => {
    const matcherItem = matchCustom<number[]>('first', o => o[0] === 1)
    expect(match([1], matchArrayWith(matcherItem)).result).toBe(true)
    expect(match([2], matchArrayWith(matcherItem)).result).toBe(false)
    expect(match<unknown>(null, matchArrayWith(matcherItem)).cause).toBe(
      'Expected array, got null',
    )
    const matcherId = matchCustom<{ id: number }>('id', o => o.id === 1)
    expect(match({ id: 1 }, matchObjectWith(matcherId)).result).toBe(true)
    expect(match({ id: 2 }, matchObjectWith(matcherId)).result).toBe(false)
    expect(match<unknown>([], matchObjectWith(matcherId)).cause).toBe(
      'Expected object, got array',
    )
  })

  it('the name is that of the matcher, also if it depends on the value', () => {
    const matcher = matchCustom<number[]>(
      o => `length ${o?.length}`,
      matchAny(),
    )
    expect(matchArrayWith(matcher).toString([1, 2])).toBe('length 2')
  })
})

describe('the keys, values, and entries of an object', () => {
  const obj: Record<string, unknown> = { b: 1, a: null }

  function test(matcher: Matcher<Record<string, unknown>>, result: boolean) {
    expect(match(obj, matcher).result).toBe(result)
  }

  it('as a list in the order of the object', () => {
    test(matchObjectKeys(matchArray(['b', 'a'])), true)
    test(matchObjectKeys(matchArray(['a', 'b'])), false)
    test(matchObjectKeysNotNull(matchArray(['b'])), true)
    test(matchObjectKeysNotNull(matchArray(['b', 'a'])), false)
    test(matchObjectValues(matchArray([1, null])), true)
    test(matchObjectValues(matchArray([1])), false)
    test(
      matchObjectEntries(
        matchDeep([
          ['b', 1],
          ['a', null],
        ]),
      ),
      true,
    )
    test(matchObjectEntries(matchDeep([['b', 1]])), false)
  })

  it('a plain list never matches, because each check makes a new one', () => {
    test(matchObjectKeys(['b', 'a']), false)
    test(matchObjectEntry(['b', 1]), false)
  })

  it('each of them', () => {
    test(matchObjectKey(matchString(/^[ab]$/u)), true)
    test(matchObjectKey('a'), false)
    test(matchObjectValue(matchOr<unknown>(1, null)), true)
    test(matchObjectValue(1), false)
    test(matchObjectKeyValue(matchString(), matchAny()), true)
    test(matchObjectKeyValue(matchString(), 1), false)
    test(matchObjectKeyValue('b', matchAny()), false)
  })

  it('a value that is no object', () => {
    expect(match<unknown>(null, matchObjectKeys(matchAny())).cause).toBe(
      'Expected object, got null',
    )
  })
})

describe('matchTypeOf and matchBoolean', () => {
  it('matchTypeOf', () => {
    function test(actual: unknown, type: string, result: boolean) {
      expect(match(actual, matchTypeOf(type)).result).toBe(result)
    }
    test(undefined, 'undefined', true)
    test(null, 'null', true)
    test(null, 'object', false)
    test({}, 'object', true)
    test([], 'object', true)
    test('a', 'string', true)
    test('a', 'number', false)
  })

  it('matchTypeOf with a matcher of the type', () => {
    const matcher = matchTypeOf(matchOr('string', 'number'))
    expect(match('a', matcher).result).toBe(true)
    expect(match(true, matcher).result).toBe(false)
  })

  it('matchBoolean', () => {
    function test(actual: unknown, result: boolean) {
      expect(match(actual, matchBoolean()).result).toBe(result)
    }
    test(true, true)
    test(false, true)
    test(0, false)
    test(null, false)
  })
})

describe('matchNullish, matchNotNullish, and matchOptional', () => {
  it('matchNullish and matchNotNullish', () => {
    function test(actual: unknown, isNullish: boolean) {
      expect(match(actual, matchNullish()).result).toBe(isNullish)
      expect(match(actual, matchNotNullish()).result).toBe(!isNullish)
    }
    test(undefined, true)
    test(null, true)
    test(0, false)
    test('', false)
    test(false, false)
    test({}, false)
  })

  it('matchOptional', () => {
    function test(actual: unknown, required: null | boolean, result: boolean) {
      const matcher = matchOptional<unknown>(matchInt(), required)
      expect(match(actual, matcher).result).toBe(result)
    }
    test(undefined, null, true)
    test(null, null, true)
    test(1, null, true)
    test('a', null, false)
    test(null, true, false)
    test(1, true, true)
    test('a', true, false)
    test(null, false, true)
    test(1, false, false)
  })
})

describe('matchArrayLength and matchStringLength', () => {
  function test(
    length: number,
    args: Parameters<typeof matchArrayLength>[0],
    result: boolean,
  ) {
    const array = Array.from({ length }, () => 0)
    expect(match(array, matchArrayLength(args)).result).toBe(result)
    const text = 'a'.repeat(length)
    expect(match(text, matchStringLength(args)).result).toBe(result)
  }

  it('without args, only the length 0 is a mismatch', () => {
    test(0, undefined, false)
    test(0, null, false)
    test(1, null, true)
    test(100, null, true)
  })

  it('a number, options, and a matcher', () => {
    test(0, 0, true)
    test(1, 0, false)
    test(0, {}, true)
    test(0, { max: 2 }, true)
    test(2, { max: 2 }, true)
    test(3, { max: 2 }, false)
    test(2, matchOr(1, 2), true)
    test(3, matchOr(1, 2), false)
  })

  it('a value of a wrong type', () => {
    expect(match<unknown>({ length: 1 }, matchArrayLength()).cause).toBe(
      'Expected array, got object',
    )
    expect(match<unknown>([1], matchStringLength()).cause).toBe(
      'Expected string, got array',
    )
  })
})

describe('matchOr and matchAnd', () => {
  it('an empty list matches as Array.prototype.some and every do', () => {
    expect(match(1, matchOr<number>()).result).toBe(false)
    expect(match(1, matchOrPipe<number>()).result).toBe(false)
    expect(match(1, matchAnd<number>()).result).toBe(true)
    expect(match(1, matchAndPipe<number>()).result).toBe(true)
  })

  function test(
    matcher: Matcher<number>,
    result: boolean,
    nestedResults: boolean[],
  ) {
    const matchResult = match(1, matcher)
    expect(matchResult.result).toBe(result)
    expect(matchResult.nested?.map(o => o.result.result)).toEqual(nestedResults)
  }

  it('one match is enough for or, and one mismatch for and', () => {
    test(matchOr(2, 3), false, [false, false])
    test(matchOr(2, 1, 3), true, [false, true, false])
    test(matchAnd(1, 1), true, [true, true])
    test(matchAnd(1, 2, 1), false, [true, false, true])
  })

  it('with pipe, the expected values after a certain result are not compared', () => {
    test(matchOrPipe(2, 1, 3), true, [false, true])
    test(matchOrPipe(2, 3), false, [false, false])
    test(matchAndPipe(1, 2, 1), false, [true, false])
    test(matchAndPipe(1, 1), true, [true, true])
  })

  it('an unknown type', () => {
    const matcher = new MatcherFew({ type: 'xor' as 'or', expecteds: [1] })
    expect(() => match(1, matcher)).toThrow('Unknown type "xor"')
  })
})

describe('matchRange', () => {
  function test(
    actual: unknown,
    options: MatchRangeOptions | null,
    result: boolean,
  ) {
    expect(match(actual, matchRange(options)).result).toBe(result)
  }

  it('base', () => {
    test([5, 10], null, true)
    test([10, 5], null, false)
    test([5.5, 10], null, false)
    test([5.5, 10], { common: { float: true } }, true)
    test([5, 10], { common: { min: 0, max: 100 } }, true)
    test([5, 200], { common: { min: 0, max: 100 } }, false)
    test([5, 10], { from: { min: 6 } }, false)
    test([5, 10], { to: { max: 9 } }, false)
    test([5, 10], { common: { min: 6 }, from: { min: 0 } }, true)
    test([null, 10], null, false)
    test([null, 10], { from: { optional: true } }, true)
  })

  it('an option of from or to overrides the common one only if it is not null', () => {
    test([5, 10], { common: { min: 6 }, from: { min: null } }, false)
    test([null, 10], { common: { optional: true } }, true)
    test([null, null], { common: { optional: true } }, true)
    test(
      [null, 10],
      { common: { optional: true }, from: { optional: false } },
      false,
    )
  })

  it('a missing value is not compared with the other one', () => {
    // In JavaScript, 5 > null and null > -5 are true
    test([5, null], { to: { optional: true } }, true)
    test([null, -5], { from: { optional: true } }, true)
  })

  it('equal values are a range, and the report names both of a wrong one', () => {
    test([5, 5], null, true)
    const report = matchResultToString(match<unknown>([10, 5], matchRange()))
    expect(report.split('\n')).toEqual([
      'range [number, number]',
      '<and 1>: Expected from <= to, got [10, 5]',
      '  expected: from <= to',
      '  actual: [10, 5]',
    ])
  })
})

describe('matchInt and matchFloat', () => {
  it('base', () => {
    function test(actual: number, isInt: boolean, isFloat: boolean) {
      const args = { min: 0, max: 2 }
      expect(match(actual, matchInt(args)).result).toBe(isInt)
      expect(match(actual, matchFloat(args)).result).toBe(isFloat)
    }
    test(1, true, true)
    test(1.5, false, true)
    test(-1, false, false)
    test(2.5, false, false)
  })
})

describe('matchIntDate', () => {
  const YEAR = 365.25 * 24 * 60 * 60 * 1000

  it('without options, 10 years before and after the call', () => {
    const date = Date.now()
    function test(years: number, result: boolean) {
      const actual = date + Math.round(years * YEAR)
      expect(match(actual, matchIntDate()).result).toBe(result)
    }
    test(0, true)
    test(-9.9, true)
    test(-10.1, false)
    test(9.9, true)
    test(10.1, false)
  })

  it('min and max', () => {
    expect(match(1, matchIntDate({ min: 0 })).result).toBe(true)
    expect(match(1, matchIntDate({ min: 2 })).result).toBe(false)
    expect(match(1, matchIntDate({ max: 2 })).result).toBe(false)
    expect(match(1, matchIntDate({ min: 0, max: 0 })).result).toBe(false)
  })
})

describe('matchRangeDate', () => {
  const date = Date.now()
  const date2019 = new Date(2019, 0, 1).getTime()
  const dateHourLater = date + 60 * 60 * 1000

  it('checks its bounds from 2020-01-01 to 15 minutes after the call', () => {
    expect(match([date - 1000, date], matchRangeDate()).result).toBe(true)
    expect(match([date2019, date], matchRangeDate()).result).toBe(false)
    expect(match([date, dateHourLater], matchRangeDate()).result).toBe(false)
  })

  it('common sets other bounds, and null keeps the default one', () => {
    function test(
      actual: [number, number],
      common: MatchRangeOptions['common'],
      result: boolean,
    ) {
      expect(match(actual, matchRangeDate({ common })).result).toBe(result)
    }
    test([date2019, date], { min: 0 }, true)
    test([date2019, date], { min: null }, false)
    test([date, dateHourLater], { max: dateHourLater }, true)
    test([date, dateHourLater], { min: 0 }, false)
  })

  it('without common, the options of from and to override the default bounds', () => {
    const matcher = matchRangeDate({ from: { min: 0 } })
    expect(match([date2019, date], matcher).result).toBe(true)
    expect(match([date, date2019], matcher).result).toBe(false)
  })
})

describe('matchValueState', () => {
  const state = new ValueState({ value: 1, hasValue: true })

  it('checks only the given properties', () => {
    expect(match(state, matchValueState({})).result).toBe(true)
    expect(match(state, matchValueState({ value: 1 })).result).toBe(true)
    expect(match(state, matchValueState({ value: 2 })).result).toBe(false)
    expect(match(state, matchValueState({ hasError: true })).result).toBe(false)
  })

  it('an object with the same properties, and one with others', () => {
    expect(match<unknown>({ value: 1 }, matchValueState({})).result).toBe(true)
    expect(match<unknown>({ other: 1 }, matchValueState({})).result).toBe(false)
    expect(match<unknown>({ loading: 1 }, matchValueState({})).result).toBe(
      false,
    )
  })
})
