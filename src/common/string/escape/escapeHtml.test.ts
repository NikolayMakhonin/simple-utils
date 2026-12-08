import { describe, it, expect } from 'vitest'
import { escapeHtml } from './escapeHtml'

describe('escapeHtml', () => {
  function test(text: string, expected: string) {
    expect(escapeHtml(text)).toBe(expected)
  }

  it('base', () => {
    test('', '')
    test('text', 'text')
    test('&', '&amp;')
    test('<', '&lt;')
    test('>', '&gt;')
    test('"', '&quot;')
    test("'", '&#039;')
    test(`a&b<c>d"e'f`, 'a&amp;b&lt;c&gt;d&quot;e&#039;f')
    test('&lt;b&gt;', '&amp;lt;b&amp;gt;')
    test('😀<', '😀&lt;')
  })

  it('null and undefined return null', () => {
    expect(escapeHtml(null)).toBeNull()
    expect(escapeHtml(undefined)).toBeNull()
  })
})
