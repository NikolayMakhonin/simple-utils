import { describe, expect, it, vi } from 'vitest'
import { compressGzip, type CompressLevel } from './compressGzip'
import { decompressGzip } from './decompressGzip'
import { Random } from 'src/common/random/Random'
import { randomInt } from 'src/common/random/helpers'

function test(data: Uint8Array, level: CompressLevel) {
  expect(decompressGzip(compressGzip(data, { level }))).toEqual(data)
}

function randomUint8Array(rnd: Random, size: number): Uint8Array {
  const arr = new Uint8Array(size)
  for (let i = 0; i < size; i++) {
    arr[i] = randomInt(rnd, 0, 256)
  }
  return arr
}

describe('compressGzip', () => {
  it('base', () => {
    const rnd = new Random(0)
    for (let i = 0; i < 10; i++) {
      const data = randomUint8Array(rnd, i)
      for (let level = 0; level <= 9; level++) {
        test(data, level as CompressLevel)
      }
    }
  })

  it('equal data compresses to equal bytes at different system times', () => {
    vi.useFakeTimers()
    try {
      const data = new Uint8Array([1, 2, 3])
      vi.setSystemTime(1000000000000)
      const compressed1 = compressGzip(data, { level: 6 })
      vi.setSystemTime(2000000000000)
      const compressed2 = compressGzip(data, { level: 6 })
      expect(compressed2).toEqual(compressed1)
    } finally {
      vi.useRealTimers()
    }
  })
})
