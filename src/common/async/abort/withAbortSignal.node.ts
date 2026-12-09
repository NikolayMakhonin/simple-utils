import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('withAbortSignal', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./withAbortSignal.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(249)
  })
})
