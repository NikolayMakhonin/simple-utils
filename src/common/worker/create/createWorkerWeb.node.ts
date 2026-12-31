import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

// The tests of the behavior are in createWorkerWeb.browser.ts, because Node.js has no web workers
describe('createWorkerWeb', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createWorkerWeb.ts', import.meta.url),
        new URL('./WorkerWeb.ts', import.meta.url),
        new URL('./WorkerBase.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1138)
  })
})
