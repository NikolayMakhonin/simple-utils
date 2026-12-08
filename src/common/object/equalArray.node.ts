import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('equalArray', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./equalArray.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(134)
  })
})
