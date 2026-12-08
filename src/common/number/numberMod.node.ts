import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('numberMod', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./numberMod.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(236)
  })
})
