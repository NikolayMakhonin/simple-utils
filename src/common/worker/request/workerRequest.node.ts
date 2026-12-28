import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('workerRequest and workerRequestHandler', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./workerRequest.ts', import.meta.url),
        new URL('./workerRequestHandler.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1017)
  })
})
