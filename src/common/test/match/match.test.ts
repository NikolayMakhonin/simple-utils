import { describe, it, expect } from 'vitest'
import { match } from './match'
import {
  matchAnd,
  matchArray,
  matchConvert,
  matchCustom,
  matchNot,
  matchObject,
  matchOr,
  matchOrPipe,
  matchAny,
} from './matchers/matchers'

describe('match', () => {
  function test(actual: unknown, expected: unknown, result: boolean) {
    expect(match(actual, expected).result).toBe(result)
  }

  it('base', () => {
    test(undefined, undefined, true)
    test(null, null, true)
    test(null, undefined, false)
    test(1, 1, true)
    test(1, 2, false)
    // As in a Set, NaN matches NaN, and -0 matches 0
    test(NaN, NaN, true)
    test(-0, 0, true)
    test('a', 'a', true)
    const object = {}
    test(object, object, true)
    test({}, {}, false)
    test(1, matchAny(), true)
  })
})

describe('match throws what a matcher throws', () => {
  const matcherError = new Error('matcher error')

  function createMatcherThrowing(error: unknown = matcherError) {
    return matchCustom<unknown>('throws', () => {
      throw error
    })
  }

  function test(
    actual: unknown,
    expected: unknown,
    errorExpected: unknown = matcherError,
  ) {
    expect(getErrorThrown(actual, expected)).toBe(errorExpected)
  }

  it('base', () => {
    test(1, createMatcherThrowing())
  })

  it('matchers that match nested values pass the error on', () => {
    test(1, matchNot(createMatcherThrowing()))
    test([1], matchArray([createMatcherThrowing()]))
    test({ a: 1 }, matchObject({ a: createMatcherThrowing() }))
    test(1, matchAnd(matchAny(), createMatcherThrowing()))
    test(
      1,
      matchConvert('value', o => o, createMatcherThrowing()),
    )
    test([1], matchNot(matchArray([createMatcherThrowing()])))
  })

  it('or without pipe passes the error on, also when another branch matches', () => {
    test(1, matchOr(createMatcherThrowing(), matchAny()))
    test(1, matchOr(matchAny(), createMatcherThrowing()))
  })

  it('or with pipe does not run the branches after a match', () => {
    expect(
      match(1, matchOrPipe(matchAny(), createMatcherThrowing())).result,
    ).toBe(true)
  })

  it('a thrown value that is not an Error', () => {
    test(1, createMatcherThrowing('matcher value'), 'matcher value')
    test(1, matchNot(createMatcherThrowing(null)), null)
  })
})

describe('match with a matcher that returns no result', () => {
  function test(matcherResult: unknown, resultText: string) {
    const matcher = matchCustom<unknown>(
      'wrong',
      () => matcherResult as boolean,
    )
    const errorText = `MatchInternalError: [test][match] the matcher wrong returned no result: ${resultText}`
    expect(String(getErrorThrown(1, matcher))).toBe(errorText)
    expect(String(getErrorThrown(1, matchNot(matcher)))).toBe(errorText)
  }

  it('base', () => {
    test(undefined, 'undefined')
    test(null, 'null')
    test(1, '1')
    test({}, '{}')
    test(Promise.resolve(true), 'Promise {}')
  })
})

function getErrorThrown(actual: unknown, expected: unknown): unknown {
  try {
    match(actual, expected)
  } catch (error) {
    return error
  }
  throw new Error('[test][getErrorThrown] match did not throw')
}
