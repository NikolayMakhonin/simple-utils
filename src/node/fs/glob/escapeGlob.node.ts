import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('escapeGlob', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./escapeGlob.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(90)
  })
})
