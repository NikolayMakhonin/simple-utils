import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('compressGzipSync', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./compressGzipSync.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(111)
  })
})
