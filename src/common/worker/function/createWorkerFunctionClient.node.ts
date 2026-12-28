import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('createWorkerFunctionClient', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createWorkerFunctionClient.ts', import.meta.url),
        new URL('./WorkerFunctionCall.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2369)
  })
})
