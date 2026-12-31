import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createMatchPath', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createMatchPath.ts', import.meta.url),
        new URL('./GlobPath.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(3078)
  })
})
