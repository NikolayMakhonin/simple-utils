import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('setOwnProperty', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./setOwnProperty.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(148)
  })
})
