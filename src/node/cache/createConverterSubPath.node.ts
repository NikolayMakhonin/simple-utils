import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createConverterSubPath', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createConverterSubPath.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(440)
  })
})
