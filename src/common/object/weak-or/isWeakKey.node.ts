import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isWeakKey', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isWeakKey.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(96)
  })
})
