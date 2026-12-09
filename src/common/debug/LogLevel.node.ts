import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('LogLevel', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./LogLevel.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(60)
  })
})
