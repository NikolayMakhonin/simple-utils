import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isNullish', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isNullish.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(99)
  })
})
