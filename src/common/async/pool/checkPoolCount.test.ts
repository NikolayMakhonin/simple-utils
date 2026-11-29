import { describe, it, expect } from 'vitest'
import { checkPoolCount } from './checkPoolCount'

describe('checkPoolCount', () => {
  it('base', () => {
    expect(() => checkPoolCount(0, '[test]')).not.toThrow()
    expect(() => checkPoolCount(1, '[test]')).not.toThrow()
    expect(() =>
      checkPoolCount(Number.MAX_SAFE_INTEGER, '[test]'),
    ).not.toThrow()
  })

  it('errors', () => {
    function testError(count: number) {
      expect(() => checkPoolCount(count, '[test]')).toThrow(
        `[test] count (${count}) should be an integer >= 0`,
      )
    }

    testError(NaN)
    testError(-1)
    testError(0.5)
    testError(Infinity)
    testError(-Infinity)
  })
})
