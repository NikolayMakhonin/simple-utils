import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('AbortSignalMock', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./AbortSignalMock.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(193)
  })
})
