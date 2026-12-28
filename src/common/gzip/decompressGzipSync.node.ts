import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('decompressGzipSync', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./decompressGzipSync.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(269)
  })
})
