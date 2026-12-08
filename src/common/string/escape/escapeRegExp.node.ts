import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('escapeRegExp', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./escapeRegExp.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(110)
  })
})
