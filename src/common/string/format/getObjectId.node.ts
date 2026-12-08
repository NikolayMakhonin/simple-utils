import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('getObjectId', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./getObjectId.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(109)
  })
})
