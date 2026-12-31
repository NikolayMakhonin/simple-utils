import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { deepEqual } from './deepEqual'

describe('deepEqual', () => {
  it('compares two objects of Buffer by their bytes', () => {
    expect(deepEqual(Buffer.from('a'), Buffer.from('a'))).toBe(true)
    expect(deepEqual(Buffer.from('a'), Buffer.from('b'))).toBe(false)
    expect(deepEqual(Buffer.from([1]), new Uint8Array([1]))).toBe(false)
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./deepEqual.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(1750)
  })
})
