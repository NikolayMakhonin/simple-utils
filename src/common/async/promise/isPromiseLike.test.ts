import { describe, it, expect } from 'vitest'
import { isPromiseLike } from './isPromiseLike'

describe('isPromiseLike', () => {
  function test(value: unknown, expected: boolean) {
    expect(isPromiseLike(value)).toBe(expected)
  }

  it('base', () => {
    test(null, false)
    test(undefined, false)
    test(false, false)
    test(0, false)
    test(0n, false)
    test('', false)
    test(Symbol('value'), false)
    test({}, false)
    test({ then: 1 }, false)
    test({ then() {} }, true)
    test(Promise.resolve(), true)
    test(() => {}, false)
    test(
      Object.assign(() => {}, { then: 1 }),
      false,
    )
    test(
      Object.assign(() => {}, { then() {} }),
      true,
    )
  })

  it('a primitive is no thenable also when its prototype has a then method, as for await', () => {
    const stringPrototype = String.prototype as { then?: unknown }
    stringPrototype.then = () => {}
    try {
      test('text', false)
    } finally {
      delete stringPrototype.then
    }
  })
})
