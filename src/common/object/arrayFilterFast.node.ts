import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('arrayFilterFast', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./arrayFilterFast.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(176)
  })
})
