import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('promiseLikeToPromise', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./promiseLikeToPromise.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(179)
  })
})
