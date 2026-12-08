import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('promiseAllWait', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./promiseAllWait.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(201)
  })
})
