import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createConverterBufferToGzip', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createConverterBufferToGzip.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(194)
  })
})
