import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('AbortControllerReusable', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./AbortControllerReusable.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(638)
  })
})
