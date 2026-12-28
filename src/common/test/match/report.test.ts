import { describe, expect, it } from 'vitest'
import { match } from './match'
import {
  matchAnd,
  matchArray,
  matchConvert,
  matchCustom,
  matchInt,
  matchIs,
  matchNot,
  matchObject,
  matchObjectEntry,
  matchOr,
  matchString,
} from './matchers/matchers'
import { matchResultToString } from './report'

describe('matchResultToString', () => {
  function test(actual: unknown, expected: unknown, lines: string[]) {
    const report = matchResultToString(match(actual, expected))
    expect(report.split('\n')).toEqual(lines)
  }

  it('base', () => {
    test(1, 2, ['', 'expected: 2', 'actual: 1'])
    test('5', 5, ['', 'expected: 5', 'actual: "5"'])
    test('a', 'b', ['', 'expected: "b"', 'actual: "a"'])
    test('a', matchIs('b'), ['', 'expected: is("b")', 'actual: "a"'])
    test('a', matchString(/b/u), [
      'Expected string to match /b/u',
      'expected: string(/b/u)',
      'actual: "a"',
    ])
    test(1, matchString(), [
      'Expected string, got number',
      'expected: string',
      'actual: 1',
    ])
    test(1, 1, ['1 matches 1'])
    test(1, matchInt(), ['1 matches number'])
  })

  it('an object with the same content', () => {
    test({ a: 1 }, { a: 1 }, [
      'An object matches only itself, not another one with the same content',
      'expected: {a: 1}',
      'actual: {a: 1}',
    ])
    test({ a: 1 }, null, ['', 'expected: null', 'actual: {a: 1}'])
    test(null, { a: 1 }, ['', 'expected: {a: 1}', 'actual: null'])
  })

  it('nested values', () => {
    test({ a: 1, b: 2, c: 3 }, matchObject({ a: 1, b: matchString(), c: 4 }), [
      'object equals {a: 1, b: string, c: 4}',
      'b: Expected string, got number',
      '  expected: string',
      '  actual: 2',
      'c:',
      '  expected: 4',
      '  actual: 3',
    ])
    test([[1, 2]], matchArray([matchArray([1, 3])]), [
      'array equals [array equals [1, 3]]',
      '0: array equals [1, 3]',
      '  1:',
      '    expected: 3',
      '    actual: 2',
    ])
    test([1, 2], matchArray([1, matchInt({ min: 5 })]), [
      'array equals [1, number({min: 5})]',
      '1: Expected number to be >= 5, got 2',
      '  expected: number({min: 5})',
      '  actual: 2',
    ])
  })

  it('a nested value without a key', () => {
    function getLength(value: unknown[]) {
      return value.length
    }
    test([1], matchConvert('length', getLength, 2), [
      'length',
      '| expected: 2',
      '  actual: 1',
    ])
    test([1], matchConvert('length', getLength, matchInt({ min: 2 })), [
      'length',
      '| Expected number to be >= 2, got 1',
      '  expected: number({min: 2})',
      '  actual: 1',
    ])
  })

  it('or and and show only the parts that explain the result', () => {
    const matchSmall = matchInt({ max: 3 })
    test(5, matchOr<unknown>(matchString(), matchSmall), [
      'or [string, number({max: 3})]',
      '<or 0>: Expected string, got number',
      '  expected: string',
      '  actual: 5',
      '<or 1>: Expected number to be <= 3, got 5',
      '  expected: number({max: 3})',
      '  actual: 5',
    ])
    test(5, matchAnd(matchInt(), matchSmall), [
      'and [number, number({max: 3})]',
      '<and 1>: Expected number to be <= 3, got 5',
      '  expected: number({max: 3})',
      '  actual: 5',
    ])
  })

  it('not shows why its matcher matches', () => {
    test(5, matchNot(matchInt()), ['not(number)', '| 5 matches number'])
    test(null, matchNot(null), ['not(null)', '| null matches null'])
    test(undefined, matchNot(undefined), [
      'not(undefined)',
      '| undefined matches undefined',
    ])
    test({ a: 'x', b: 2 }, matchNot(matchObject({ a: 'x', b: matchInt() })), [
      'not(object equals {a: "x", b: number})',
      '| object equals {a: "x", b: number}',
      '  a: "x" matches "x"',
      '  b: 2 matches number',
    ])
    test(5, matchNot(matchOr<unknown>(matchString(), matchInt())), [
      'not(or [string, number])',
      '| or [string, number]',
      '  <or 1>: 5 matches number',
    ])
  })

  it('not inside not shows a mismatch', () => {
    test({ a: 2 }, matchNot(matchObject({ a: matchNot(1) })), [
      'not(object equals {a: not(1)})',
      '| object equals {a: not(1)}',
      '  a: not(1)',
      '    | expected: 1',
      '      actual: 2',
    ])
  })

  it('a text of several lines', () => {
    const matcher = matchCustom('line 1\nline 2', () => false)
    test({ a: 1 }, matchObjectEntry(matcher).name('entries'), [
      'entries',
      'a:',
      '  expected: line 1',
      '  line 2',
      '  actual: ["a", 1]',
    ])
  })
})
