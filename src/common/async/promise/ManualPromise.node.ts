import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('ManualPromise', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./ManualPromise.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(158)
  })
})
