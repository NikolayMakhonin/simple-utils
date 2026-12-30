import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('ObjectPool', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./ObjectPool.ts', import.meta.url),
        new URL('./checkRange.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(3334)
  })
})
