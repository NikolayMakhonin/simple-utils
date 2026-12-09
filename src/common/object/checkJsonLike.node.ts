import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('checkJsonLike', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./checkJsonLike.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(482)
  })
})
