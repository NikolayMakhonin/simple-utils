import { describe, it, expect } from 'vitest'
import { expectedToString } from '../helpers'
import { match } from '../match'
import type { Matcher } from '../Matcher'
import {
  matchAnd,
  matchAndPipe,
  matchAny,
  matchArray,
  matchArrayBuffer,
  matchArrayIncludes,
  matchArrayItem,
  matchConstructor,
  matchConvert,
  matchCustom,
  matchDeep,
  matchEnum,
  matchIn,
  matchInstanceOf,
  matchInt,
  matchIs,
  matchIsNonStrict,
  matchNever,
  matchNot,
  matchNumber,
  matchObject,
  matchObjectEntry,
  matchObjectPartial,
  matchOr,
  matchOrPipe,
  matchRange,
  matchRangeDate,
  matchRef,
  matchString,
  matchUuid,
  type MatchRangeOptions,
} from './matchers'
import { MatcherArray } from './MatcherArray'
import { MatcherFew } from './MatcherFew'
import type { MatchNumberArgs } from './MatcherNumber'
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
    const create = (value: number) => ({ __proto__: null, a: value })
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
    enumObject: Record<string, any>,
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

  it('a symbol is a mismatch, not an error of the matcher', () => {
    test(Symbol('x'), null, false)
  })
})

describe('matchNumber', () => {
  function test(
    actual: unknown,
    args: MatchNumberArgs | null,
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
      args: null | MatchNumberArgs,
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
    test(matchArrayItem(null, matchInt()), 'array items(number)')
    test(matchObject(), 'object')
    test(matchObject({ a: 1 }), 'object equals {a: 1}')
    test(matchObjectPartial({ a: 1 }), 'object includes {a: 1}')
    test(new MatcherObjectEntry(), 'object entries')
    test(matchObjectEntry(matchAny()), 'object entries(any)')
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
    test('ab', /b/, true)
    test('ab', /c/, false)
    test('ab', o => o === 'ab', true)
    test('ab', o => o === 'a', false)
  })

  it('flags g and y do not change the result of the next call', () => {
    const patternGlobal = /a/g
    const matcherGlobal = matchString(patternGlobal)
    expect(match('a', matcherGlobal).result).toBe(true)
    expect(match('a', matcherGlobal).result).toBe(true)
    expect(patternGlobal.lastIndex).toBe(0)
    const matcherSticky = matchString(/a/y)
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
      matchType: 'other' as any,
    })
    expect(() => match([1], matcher)).toThrow(/Unknown matchType "other"/)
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

  it('errors', () => {
    expect(() => match(undefined, matchRef())).toThrow(/expected is not set/)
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
})

describe('matchRangeDate', () => {
  it('checks its bounds from 2020-01-01 to 15 minutes after the call', () => {
    const date = Date.now()
    const date2019 = new Date(2019, 0, 1).getTime()
    const dateHourLater = date + 60 * 60 * 1000
    expect(match([date - 1000, date], matchRangeDate()).result).toBe(true)
    expect(match([date2019, date], matchRangeDate()).result).toBe(false)
    expect(match([date, dateHourLater], matchRangeDate()).result).toBe(false)
  })
})
