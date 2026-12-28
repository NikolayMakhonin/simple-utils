import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('converterSetToArray', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./converterSetToArray.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(80)
  })
})
