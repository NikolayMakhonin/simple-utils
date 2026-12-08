import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('getStackTrace', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./getStackTrace.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(187)
  })
})
