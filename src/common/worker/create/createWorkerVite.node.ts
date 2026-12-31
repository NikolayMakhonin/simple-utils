import { fileURLToPath } from 'url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import type { IWorker } from './types'
import { WorkerErrorType } from '../WorkerError'
import { createWorkerVite } from './createWorkerVite'

describe('createWorkerVite', () => {
  beforeAll(() => {
    // These tests cause errors on purpose, and createWorkerVite writes each of them to the console
    vi.spyOn(console, 'error').mockReturnValue()
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  /** Gives the next messages of the worker, and ends the worker */
  async function getMessages(
    worker: IWorker,
    count: number,
  ): Promise<unknown[]> {
    const messages: unknown[] = []
    await new Promise<void>(resolve => {
      worker.on('message', message => {
        messages.push(message)
        if (messages.length === count) {
          resolve()
        }
      })
    })
    await worker.terminate()
    return messages
  }

  it('rejects when the script throws during import, and writes the error to the console', async () => {
    const error = await createWorkerVite(
      new URL('../-test/worker-throw.ts', import.meta.url),
    ).catch((o: unknown) => o)
    expect(error).toMatchObject({
      name: 'WorkerError',
      type: WorkerErrorType.fatalError,
      cause: {
        message: 'test worker error',
        // The line of the throw in worker-throw.ts. Vite removes a type from that file, which moves the throw to another
        // line. So only a source map gives this line in the stack
        stack: expect.stringContaining('worker-throw.ts:6:') as string,
      },
    })
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\[createWorkerVite\] error in the worker thread of script \(.*worker-throw\.ts\)$/u,
      ),
      error,
    )
  })

  it('rejects when the script posts a message during import', async () => {
    await expect(
      createWorkerVite(
        new URL('../-test/worker-message-early.ts', import.meta.url),
      ),
    ).rejects.toMatchObject({
      name: 'WorkerError',
      type: WorkerErrorType.messageError,
      message: expect.stringContaining('1n') as string,
    })
  })

  it('passes messages posted after import to the caller, also when an earlier call has failed', async () => {
    const [failed, worker] = await Promise.allSettled([
      createWorkerVite(new URL('../-test/worker-throw.ts', import.meta.url)),
      createWorkerVite(
        new URL('../-test/worker-message-late.ts', import.meta.url),
      ),
    ])
    expect(failed.status).toBe('rejected')
    expect(
      await getMessages((worker as PromiseFulfilledResult<IWorker>).value, 2),
    ).toEqual([1n, 2n])
  })

  it('takes a path, and loads the config file of the options', async () => {
    const worker = await createWorkerVite(
      fileURLToPath(new URL('../-test/worker-config.ts', import.meta.url)),
      {
        configFile: fileURLToPath(
          new URL('../-test/vite.config.define.ts', import.meta.url),
        ),
      },
    )
    expect(await getMessages(worker, 1)).toEqual(['loaded'])
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createWorkerVite.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(975)
  })
})
