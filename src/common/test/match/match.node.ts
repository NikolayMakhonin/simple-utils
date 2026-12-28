import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('match', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./match.ts', import.meta.url),
        new URL('./check.ts', import.meta.url),
        new URL('./report.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
        new URL('./Matcher.ts', import.meta.url),
        new URL('./matchers/constants.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2798)
  })
})
