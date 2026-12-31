import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isAbortError', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isAbortError.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(89)
  })
})
