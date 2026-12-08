import { describe, it, expect } from 'vitest'
import { escapeRegExp } from './escapeRegExp'

describe('escapeRegExp', () => {
  function test(text: string) {
    // eslint-disable-next-line require-unicode-regexp -- the check of a pattern without the flag u, which callers write too
    expect(new RegExp(`^${escapeRegExp(text)}$`).test(text)).toBe(true)
    expect(new RegExp(`^${escapeRegExp(text)}$`, 'u').test(text)).toBe(true)
  }

  it('base', () => {
    expect(escapeRegExp(null)).toBeNull()
    expect(escapeRegExp(undefined)).toBeNull()
    expect(escapeRegExp('')).toBe('')
    expect(escapeRegExp('abc')).toBe('abc')
  })

  it('special characters match literally, also with the u flag', () => {
    test('/\\^$*+?.()|[]{}')
    test('a.b')
    test('(a|b)*')
    test('[a-z]')
  })

  it('escaped special characters do not match other text', () => {
    expect(new RegExp(escapeRegExp('a.b'), 'u').test('axb')).toBe(false)
    expect(new RegExp(escapeRegExp('a*'), 'u').test('aa')).toBe(false)
    expect(new RegExp(escapeRegExp('[a]'), 'u').test('a')).toBe(false)
  })
})
