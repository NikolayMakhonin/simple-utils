import { describe, expect, it, vi } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { workerServerStart } from './workerServerStart'

describe('workerServerStart', () => {
  it('does nothing in the main thread, which has no parent', async () => {
    const onRejection = vi.fn()
    process.on('unhandledRejection', onRejection)
    workerServerStart()
    // The server waits for this import too. An unhandled rejection comes before the timer
    await import('worker_threads')
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
    process.off('unhandledRejection', onRejection)
    expect(onRejection).not.toHaveBeenCalled()
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./workerServerStart.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1163)
  })
})
