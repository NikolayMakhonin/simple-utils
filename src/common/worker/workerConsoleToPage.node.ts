import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('workerConsoleToPage', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./workerConsoleToPage.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(576)
  })
})
