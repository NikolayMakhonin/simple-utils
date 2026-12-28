import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArrayBuffer } from './matchArrayBuffer'

describe('matchArrayBuffer', () => {
  function test(
    actual: unknown,
    expected: null | { readonly byteLength: number } | string,
    result: boolean,
  ) {
    expect(match(actual, matchArrayBuffer(expected)).result).toBe(result)
  }

  function createBuffer(...bytes: number[]): ArrayBuffer {
    return new Uint8Array(bytes).buffer
  }

  it('base', () => {
    test(null, null, false)
    test({}, null, false)
    test(createBuffer(), null, true)
    test(createBuffer(1), null, true)
    test(createBuffer(), createBuffer(), true)
    test(createBuffer(1), createBuffer(), false)
    test(createBuffer(1), createBuffer(1), true)
    test(createBuffer(1, 2), createBuffer(1, 3), false)
  })

  it('views are compared by the bytes of their range', () => {
    const buffer = createBuffer(1, 2, 3, 4)
    test(new Uint8Array([1, 2]), createBuffer(1, 2), true)
    test(createBuffer(1, 2), new Uint8Array([1, 2]), true)
    test(new Uint8Array([1, 2]), new Uint8Array([1, 3]), false)
    test(new Uint8Array(buffer, 1, 2), createBuffer(2, 3), true)
    test(new DataView(buffer, 2), createBuffer(3, 4), true)
    test(new Uint16Array(buffer), buffer, true)
    test(new Uint16Array(buffer), createBuffer(1, 2, 3, 5), false)
  })

  it('a string is compared by its UTF-8 bytes', () => {
    test(createBuffer(0x61, 0x62), 'ab', true)
    test(new Uint8Array([0x61, 0x62]), 'ab', true)
    test(new Uint8Array([0x61, 0x63]), 'ab', false)
    test(new Uint8Array([0xc3, 0xa9]), 'é', true)
  })

  it('a value that has no text is a mismatch, not an error of the matcher', () => {
    test(Symbol('x'), null, false)
    test(Object.create(null), null, false)
  })

  it('the reasons', () => {
    function testCause(actual: unknown, cause: string) {
      const expected = new Uint8Array([1, 2])
      expect(match(actual, matchArrayBuffer(expected)).cause).toBe(cause)
    }
    testCause('12', 'Expected array buffer')
    testCause(createBuffer(1), 'Expected array buffer length to be 2, got 1')
    testCause(createBuffer(1, 3), 'Expected array buffer byte 1 to be 2, got 3')
  })
})
