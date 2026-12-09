import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('getEnumValues', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./getEnumValues.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(233)
  })
})
