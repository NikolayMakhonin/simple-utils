import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('constants', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./constants.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(124)
  })
})
