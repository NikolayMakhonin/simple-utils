import { describe, it, expect } from 'vitest'
import { isWeakKey } from './isWeakKey'

describe('isWeakKey', () => {
  function test(value: unknown, expected: boolean) {
    expect(isWeakKey(value)).toBe(expected)
  }

  it('base', () => {
    test(null, false)
    test(undefined, false)
    test(false, false)
    test(0, false)
    test(0n, false)
    test('', false)
    test(Symbol('key'), false)
    test({}, true)
    test(() => {}, true)
  })
})
