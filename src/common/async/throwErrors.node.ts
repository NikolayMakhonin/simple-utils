import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('throwErrors', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./throwErrors.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(85)
  })
})
