import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('Subject', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./Subject.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(2466)
  })
})
