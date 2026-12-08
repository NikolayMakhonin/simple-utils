import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('abortSignalToPromise', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./abortSignalToPromise.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(120)
  })
})
