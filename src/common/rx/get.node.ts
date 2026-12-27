import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('get', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./get.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(70)
  })
})
