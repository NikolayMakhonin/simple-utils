import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('SUPPRESS_ABORT_ERROR', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./constants.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(105)
  })
})
