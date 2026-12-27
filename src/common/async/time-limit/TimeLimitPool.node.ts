import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('TimeLimitPool', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./TimeLimitPool.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(629)
  })
})
