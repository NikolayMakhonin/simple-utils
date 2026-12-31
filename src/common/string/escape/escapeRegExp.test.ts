import { describe, it, expect } from 'vitest'
import { escapeRegExp } from './escapeRegExp'

describe('escapeRegExp', () => {
  it('base', () => {
    expect(escapeRegExp(null)).toBeNull()
    expect(escapeRegExp(undefined)).toBeNull()
    expect(escapeRegExp('')).toBe('')
    expect(escapeRegExp('abc')).toBe('abc')
    expect(escapeRegExp('Ab_2 "ы"')).toBe('Ab_2 "ы"')
    expect(escapeRegExp('a.b*')).toBe('a\\.b\\*')
    expect(escapeRegExp('2-2')).toBe('\\x32\\x2d2')
    expect(escapeRegExp('a&b')).toBe('a\\x26b')
  })

  // Puts the result after a part of a pattern that matches textBefore
  function testAfter(patternBefore: string, textBefore: string) {
    for (const flags of FLAGS) {
      for (const text of TEXTS) {
        const pattern = `^${patternBefore}${escapeRegExp(text)}$`
        const regExp = new RegExp(pattern, flags)
        expect(TEXTS.filter(o => regExp.test(textBefore + o))).toEqual([text])
      }
    }
  }

  it('the result matches exactly the text', () => {
    testAfter('', '')
  })

  it('the result matches exactly the text after a back reference and after \\0', () => {
    testAfter('(a)\\1', 'aa')
    testAfter('\\0', '\0')
  })

  it('in a character class, the result stands for each character of the text', () => {
    function testClass(escaped: string, flags: string, text: string) {
      const regExp = new RegExp(`^[${escaped}]$`, flags)
      expect(CHARACTERS.filter(o => regExp.test(o))).toEqual(
        CHARACTERS.filter(o => text.includes(o)),
      )
    }
    for (const flags of FLAGS) {
      for (const text of TEXTS) {
        testClass(escapeRegExp(text), flags, text)
      }
      // Two results side by side
      testClass(escapeRegExp('a&') + escapeRegExp('&b'), flags, 'a&b')
    }
  })
})

const FLAGS = ['', 'u', 'v']

// The printable characters of ASCII
const CHARACTERS = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
)

const TEXTS = [
  ...CHARACTERS,
  // In a character class with the flag v, two equal punctuation marks side by side, such as &&, have a meaning
  ...CHARACTERS.map(o => o + o),
  ...['a.b', 'axb', 'a*', '(a|b)*', '[a]', '[a-z]', 'a-z', '/-?', '12'],
  '/\\^$*+?.()|[]{}',
]
