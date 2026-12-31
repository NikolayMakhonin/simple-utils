import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('deepEqual', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./deepEqual.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(1576)
  })
})
