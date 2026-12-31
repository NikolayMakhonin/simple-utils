import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('deepCheckJsonLike', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./deepCheckJsonLike.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(269)
  })
})
