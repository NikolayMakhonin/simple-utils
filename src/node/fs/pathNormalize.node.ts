import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('pathNormalize', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./pathNormalize.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(149)
  })
})
