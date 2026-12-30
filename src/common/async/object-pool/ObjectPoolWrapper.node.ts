import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('ObjectPoolWrapper', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./ObjectPoolWrapper.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(615)
  })
})
