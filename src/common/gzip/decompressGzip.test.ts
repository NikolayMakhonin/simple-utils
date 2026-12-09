import { describe, expect, it } from 'vitest'
import { compressGzip, type CompressLevel } from './compressGzip'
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
  // A gzip file of several members holds the gzip data of each member one after another
  function test(level: CompressLevel, ...members: number[][]) {
    const file = new Uint8Array(
      members.flatMap(member => [
        ...compressGzip(new Uint8Array(member), { level }),
      ]),
    )
    expect(decompressGzip(file)).toEqual(new Uint8Array(members.flat()))
  }

  it('a file of several members gives the data of every member in their order', () => {
    // Level 0 stores the data, while level 6 compresses it, which takes another path of the decompression
    for (const level of [0, 6] as const) {
      test(level, [1, 2, 3], [4, 5])
      test(level, [1, 2], [3, 4, 5])
      test(level, [1, 2, 3], [4, 5, 6])
      test(level, [], [1, 2, 3])
      test(level, [1, 2, 3], [])
      test(level, [1], [2, 3], [4, 5, 6])
    }
  })

  it('errors', () => {
    const member = compressGzip(new Uint8Array([1, 2, 3]), { level: 6 })
    expect(() => decompressGzip(new Uint8Array([]))).toThrow()
    expect(() => decompressGzip(new Uint8Array([1, 2, 3]))).toThrow()
    // A file cut in its compressed data, and one cut in its last 8 bytes, which hold the checksum and the length
    expect(() => decompressGzip(member.subarray(0, 12))).toThrow()
    expect(() => decompressGzip(member.subarray(0, -1))).toThrow()
    // Bytes after the last member that form no member
    expect(() => decompressGzip(new Uint8Array([...member, 0]))).toThrow()
    expect(() =>
      decompressGzip(new Uint8Array([...member, 0, 0, 0, 0])),
    ).toThrow()
  })
})
