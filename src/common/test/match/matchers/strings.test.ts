import { describe, expect, it } from 'vitest'
import { match } from '../match'
import type { MatchStringPattern } from './MatcherString'
import { matchString, matchUuid } from './strings'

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
