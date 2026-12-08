import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('fixStackTrace', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./fixStackTrace.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(244)
  })
})
