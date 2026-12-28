import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('converterMapToObject', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./converterMapToObject.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(237)
  })
})
