import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('getStackFrames', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./getStackFrames.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(139)
  })
})
