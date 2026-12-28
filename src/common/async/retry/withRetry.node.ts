import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('withRetry', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./withRetry.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(221)
  })
})
