import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('globToRelative', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./globToRelative.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(421)
  })
})
