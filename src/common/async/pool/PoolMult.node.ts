import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('PoolMult', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./PoolMult.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(900)
  })
})
