import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('Derived', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./Derived.ts', import.meta.url),
        new URL('./DerivedConnection.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2268)
  })
})
