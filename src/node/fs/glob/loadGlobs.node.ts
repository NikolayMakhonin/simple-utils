import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('loadGlobs', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./loadGlobs.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(900)
  })
})
