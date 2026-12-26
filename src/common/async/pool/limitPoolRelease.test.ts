import { describe, expect, it } from 'vitest'
import { limitPoolRelease } from './limitPoolRelease'

describe('limitPoolRelease', () => {
  it('base', () => {
    for (const dontThrow of [undefined, null, false, true]) {
      expect(limitPoolRelease(0, 0, dontThrow, '[test]')).toBe(0)
      expect(limitPoolRelease(0, 2, dontThrow, '[test]')).toBe(0)
      expect(limitPoolRelease(1, 2, dontThrow, '[test]')).toBe(1)
      expect(limitPoolRelease(2, 2, dontThrow, '[test]')).toBe(2)
    }
    expect(limitPoolRelease(1, 0, true, '[test]')).toBe(0)
    expect(limitPoolRelease(3, 2, true, '[test]')).toBe(2)
  })

  it('errors', () => {
    for (const dontThrow of [undefined, null, false]) {
      expect(() => limitPoolRelease(3, 2, dontThrow, '[test]')).toThrow(
        '[test] count (3) > releaseAvailable (2)',
      )
      expect(() => limitPoolRelease(3, 2, dontThrow, '[test]', 0)).toThrow(
        '[test] count[0] (3) > releaseAvailable (2)',
      )
    }
    for (const count of [-1, 0.5, NaN]) {
      for (const dontThrow of [false, true]) {
        expect(() => limitPoolRelease(count, 2, dontThrow, '[test]')).toThrow(
          `[test] count (${count}) should be an integer >= 0`,
        )
      }
    }
  })
})
