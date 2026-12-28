import { describe, expect, it } from 'vitest'
import { match } from '../match'
import type { Matcher } from '../Matcher'
import { matchArray } from './arrays'
import { matchOr } from './logic'
import { matchDeep } from './matchDeep'
import { matchInt } from './numbers'
import {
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
} from './objects'
import { matchString } from './strings'
import { matchAny } from './values'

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
