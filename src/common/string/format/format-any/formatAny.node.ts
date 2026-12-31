import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('formatAny', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./formatAny.ts', import.meta.url),
        new URL('./context.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(5117)
  })
})
