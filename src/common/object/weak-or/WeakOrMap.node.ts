import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('WeakOrMap', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./WeakOrMap.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(349)
  })
})
