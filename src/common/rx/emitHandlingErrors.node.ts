import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('emitHandlingErrors', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./emitHandlingErrors.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(136)
  })
})
