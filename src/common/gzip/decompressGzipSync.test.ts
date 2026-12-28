import { describe, expect, it } from 'vitest'
import { compressGzipSync } from './compressGzipSync'
import { decompressGzipSync, isGzipCompressed } from './decompressGzipSync'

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
    test([...compressGzipSync(new Uint8Array([1, 2, 3]), { level: 6 })], true)
  })
})

describe('decompressGzipSync', () => {
  it('throws for every cut of a file', () => {
    // The function gunzipSync of fflate allocates as many bytes as the last 4 bytes of the data tell. In a cut file,
    // these are other bytes, so for most files they tell a number of up to 4 GB. For the cuts of this file, it is small
    const file = compressGzipSync(new Uint8Array([]), { level: 0 })
    for (let length = 0; length < file.length; length++) {
      expect(() => decompressGzipSync(file.subarray(0, length))).toThrow()
    }
  })

  it('throws for data that does not begin like a gzip file', () => {
    expect(() => decompressGzipSync(new Uint8Array([1, 2, 3]))).toThrow(
      new Error(
        '[decompressGzipSync] data of 3 bytes is too short for a gzip file',
      ),
    )
    expect(() => decompressGzipSync(new Uint8Array(100))).toThrow()
  })
})
