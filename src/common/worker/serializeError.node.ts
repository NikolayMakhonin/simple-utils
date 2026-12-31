import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('serializeError and deserializeError', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./serializeError.ts', import.meta.url),
        new URL('./WorkerError.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1672)
  })
})
