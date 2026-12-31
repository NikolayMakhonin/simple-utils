import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('logErrorAfterEnd', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./logErrorAfterEnd.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(175)
  })
})
