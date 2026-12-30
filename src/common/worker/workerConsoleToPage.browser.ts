import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWorkerWeb } from './create/createWorkerWeb'

// The tests without a real worker are in workerConsoleToPage.test.ts
describe('workerConsoleToPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('the page makes the calls of the console of a real web worker in their order, apart from a call that the worker keeps', async () => {
    const calls: unknown[][] = []
    for (const method of ['log', 'assert', 'count', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        calls.push([method, ...args])
      })
    }
    const worker = await createWorkerWeb(
      new URL('./-test/worker-console.ts', import.meta.url),
    )
    await new Promise(resolve => {
      worker.on('message', resolve)
    })
    expect(calls).toEqual([
      ['log', 'logged', 1, '{a: 1}'],
      ['assert', true, 'holds'],
      ['assert', false, 'fails'],
      [
        'error',
        '%s with',
        'Item',
        expect.stringContaining('an error of the worker'),
      ],
    ])
    await worker.terminate()
  })
})
