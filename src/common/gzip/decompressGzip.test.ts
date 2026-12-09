import { describe, expect, it } from 'vitest'
import { compressGzip } from './compressGzip'
import { decompressGzip, isGzipCompressed } from './decompressGzip'

describe('isGzipCompressed', () => {
  function test(bytes: number[], expected: boolean) {
    expect(isGzipCompressed(new Uint8Array(bytes))).toBe(expected)
  }

  it('base', () => {
    test([], false)
    test([0x1f], false)
    test([0x1f, 0x8b], true)
    test([0x8b, 0x1f], false)
    test([0x1e, 0x8b], false)
    test([0x1f, 0x8a], false)
    test([0, 0x1f, 0x8b], false)
    test([...compressGzip(new Uint8Array([1, 2, 3]), { level: 6 })], true)
  })
})

describe('decompressGzip', () => {
  it('errors', () => {
    const file = compressGzip(new Uint8Array([1, 2, 3]), { level: 6 })
    expect(() => decompressGzip(new Uint8Array([]))).toThrow()
    expect(() => decompressGzip(new Uint8Array([1, 2, 3]))).toThrow()
    // A file cut in its compressed data, and one cut in its last 8 bytes, which hold the checksum and the length
    expect(() => decompressGzip(file.subarray(0, 12))).toThrow()
    expect(() => decompressGzip(file.subarray(0, -1))).toThrow()
  })
})
