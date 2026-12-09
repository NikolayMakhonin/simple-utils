import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isPromiseLike', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isPromiseLike.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(129)
  })
})
