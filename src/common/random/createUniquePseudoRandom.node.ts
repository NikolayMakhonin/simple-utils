import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createUniquePseudoRandom', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createUniquePseudoRandom.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(755)
  })
})
