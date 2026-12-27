import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('isObservable', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./isObservable.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(79)
  })
})
