import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isPlainObject', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isPlainObject.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(145)
  })
})
