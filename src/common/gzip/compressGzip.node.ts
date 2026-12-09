import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('compressGzip', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./compressGzip.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(107)
  })
})
