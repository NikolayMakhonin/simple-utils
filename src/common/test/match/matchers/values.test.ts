import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchOr } from './logic'
import { matchInt } from './numbers'
import { matchObject } from './objects'
import {
  matchAny,
  matchBoolean,
  matchConstructor,
  matchEnum,
  matchIn,
  matchInstanceOf,
  matchIs,
  matchIsNonStrict,
  matchNever,
  matchNotNullish,
  matchNullish,
  matchOptional,
  matchRef,
  matchTypeOf,
} from './values'

describe('matchAny and matchNever', () => {
  it('base', () => {
    expect(match(undefined, matchAny()).result).toBe(true)
    expect(match(undefined, matchNever()).result).toBe(false)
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
