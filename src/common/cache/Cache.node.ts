import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('Cache', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./Cache.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(3165)
  })
})
