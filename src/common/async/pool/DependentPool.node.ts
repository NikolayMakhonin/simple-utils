import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('DependentPool', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./DependentPool.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(557)
  })
})
