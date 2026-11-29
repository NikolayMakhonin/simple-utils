import { describe, it, expect } from 'vitest'
import { checkRange } from './checkRange'

describe('checkRange', () => {
  it('base', () => {
    expect(() => checkRange(0, 0, '[test]')).not.toThrow()
    expect(() => checkRange(0, 1, '[test]')).not.toThrow()
    expect(() => checkRange(1, 1, '[test]')).not.toThrow()
    expect(() => checkRange(0, Number.MAX_SAFE_INTEGER, '[test]')).not.toThrow()
  })

  it('errors', () => {
    function testError(start: number, end: number) {
      expect(() => checkRange(start, end, '[test]')).toThrow(
        `[test] start (${start}) and end (${end}) should be integers with 0 <= start <= end`,
      )
    }

    testError(-1, 0)
    testError(0.5, 1)
    testError(0, 1.5)
    testError(2, 1)
    testError(NaN, 1)
    testError(0, NaN)
    testError(0, Infinity)
  })
})
