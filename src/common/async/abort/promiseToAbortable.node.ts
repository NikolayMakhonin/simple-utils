import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('promiseToAbortable', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./promiseToAbortable.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(237)
  })
})
