import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('clickAll', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./clickAll.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(95)
  })
})
