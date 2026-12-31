import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createWorkerConnectPool', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createWorkerConnectPool.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2022)
  })
})
