import { describe, it, expect } from 'vitest'
import { toHex } from './toHex'

describe('toHex', () => {
  function test(bytes: number[], expected: string) {
    expect(toHex(new Uint8Array(bytes))).toBe(expected)
  }

  it('base', () => {
    test([], '')
    test([0, 9, 10, 15, 16, 255], '00090a0f10ff')
  })

  it('gives each byte value as two lowercase hex digits', () => {
    for (let byte = 0; byte < 256; byte++) {
      const hex = toHex(new Uint8Array([byte]))
      expect(hex).toMatch(/^[\da-f]{2}$/u)
      expect(Number.parseInt(hex, 16)).toBe(byte)
    }
  })

  it('reads the bytes of a view of any type from its byteOffset to its byteLength', () => {
    const { buffer } = new Uint8Array([0xde, 0xad, 0xbe, 0xef])
    expect(toHex(new Uint8Array(buffer, 1, 2))).toBe('adbe')
    expect(toHex(new Uint16Array(buffer, 2, 1))).toBe('beef')
    expect(toHex(new DataView(buffer, 1, 3))).toBe('adbeef')
  })
})
