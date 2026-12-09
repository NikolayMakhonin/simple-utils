import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('promiseFinally', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./promiseFinally.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(295)
  })
})
