import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('globGitIgnoreToPicomatch', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./globGitIgnoreToPicomatch.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(295)
  })
})
