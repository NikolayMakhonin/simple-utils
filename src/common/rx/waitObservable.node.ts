import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('waitObservable', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./waitObservable.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(331)
  })
})
