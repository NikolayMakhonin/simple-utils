import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('Pools', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./Pools.ts', import.meta.url),
        new URL('./limitPoolRelease.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2330)
  })
})
