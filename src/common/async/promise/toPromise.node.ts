import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('toPromise', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./toPromise.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(171)
  })
})
