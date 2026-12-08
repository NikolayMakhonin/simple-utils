import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('WeakOrSet', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./WeakOrSet.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(286)
  })
})
