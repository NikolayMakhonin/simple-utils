import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IWorker } from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import { createWorkerWeb } from './createWorkerWeb'
import { WorkerWeb } from './WorkerWeb'

const CODE_ECHO = 'self.onmessage = ({ data }) => { self.postMessage(data) }'

function createUrl(code: string): string {
  return URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
}

function waitMessage(worker: IWorker): Promise<unknown> {
  return new Promise(resolve => {
    worker.on('message', resolve)
  })
}

describe('createWorkerWeb and WorkerWeb', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('messages go in both directions, and the objects of the transfer list are moved', async () => {
    const worker = await createWorkerWeb(createUrl(CODE_ECHO))
    const messagePromise = waitMessage(worker)
    const { buffer } = new Uint8Array([1, 2])
    worker.postMessage({ buffer }, [buffer])
    expect(buffer.byteLength).toBe(0)
    expect(await messagePromise).toEqual({
      buffer: new Uint8Array([1, 2]).buffer,
    })
    await worker.terminate()
  })

  it('an uncaught error of the worker reaches the listeners and the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    const worker = await createWorkerWeb(
      createUrl('setTimeout(() => { throw new Error("test error") })'),
    )
    const error = await new Promise<Error>(resolve => {
      worker.on('error', resolve)
    })
    expect(error).toBeInstanceOf(WorkerError)
    expect(error).toMatchObject({
      type: WorkerErrorType.fatalError,
      message: expect.stringContaining('test error') as string,
    })
    expect(consoleError.mock.calls).toEqual([
      [
        expect.stringContaining(
          '[createWorkerWeb] error in the web worker of script (blob:',
        ),
        error,
      ],
    ])
    await worker.terminate()
  })

  it('rejects for a script that the browser refuses at once', async () => {
    await expect(createWorkerWeb('http://')).rejects.toThrow()
  })

  it('a message that cannot be read gives a WorkerError', () => {
    const webWorker = new Worker(createUrl(CODE_ECHO))
    const worker = new WorkerWeb(webWorker)
    const listener = vi.fn()
    worker.on('messageerror', listener)
    webWorker.dispatchEvent(new MessageEvent('messageerror'))
    expect(listener.mock.calls).toEqual([
      [
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerWeb] message error',
        ),
      ],
    ])
    webWorker.terminate()
  })

  it('makes the call of the console that the worker has sent, and gives its message to no listener of `message`', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const worker = await createWorkerWeb(
      createUrl(`
        self.postMessage(null)
        self.postMessage({ type: 'console', level: 'warn', args: ['a', 1, null] })
        self.postMessage({ type: 'other' })
        self.postMessage('end')
      `),
    )
    const messages: unknown[] = []
    await new Promise<void>(resolve => {
      worker.on('message', message => {
        messages.push(message)
        if (message === 'end') {
          resolve()
        }
      })
    })
    expect(messages).toEqual([null, { type: 'other' }, 'end'])
    expect(consoleWarn.mock.calls).toEqual([['a', 1, null]])
    await worker.terminate()
  })

  it('calls a listener once that is added twice, and one call of off removes it', async () => {
    const worker = await createWorkerWeb(createUrl(CODE_ECHO))
    const listener = vi.fn()
    const listenerRemoved = vi.fn()
    expect(worker.on('message', listener)).toBe(worker)
    expect(worker.on('message', listener)).toBe(worker)
    worker.on('message', listenerRemoved)
    worker.on('message', listenerRemoved)
    expect(worker.off('message', listenerRemoved)).toBe(worker)
    // It was never added
    worker.off('message', () => {})
    const messagePromise = waitMessage(worker)
    worker.postMessage(1, [])
    expect(await messagePromise).toBe(1)
    expect(listener.mock.calls).toEqual([[1]])
    expect(listenerRemoved).not.toHaveBeenCalled()
    await worker.terminate()
  })

  it('a listener that was removed can be added again', async () => {
    const worker = await createWorkerWeb(createUrl(CODE_ECHO))
    const listener = vi.fn()
    worker.on('message', listener)
    worker.off('message', listener)
    worker.on('message', listener)
    const messagePromise = waitMessage(worker)
    worker.postMessage(1, [])
    await messagePromise
    expect(listener.mock.calls).toEqual([[1]])
    await worker.terminate()
  })

  it('terminate ends the worker', async () => {
    const worker = await createWorkerWeb(createUrl(CODE_ECHO))
    const listener = vi.fn()
    worker.on('message', listener)
    const messagePromise = waitMessage(worker)
    worker.postMessage(1, [])
    await messagePromise
    await expect(worker.terminate()).resolves.toBeUndefined()
    worker.postMessage(2, [])
    // A running worker answers sooner than another one that has to start first
    const workerOther = await createWorkerWeb(createUrl(CODE_ECHO))
    const messageOtherPromise = waitMessage(workerOther)
    workerOther.postMessage(3, [])
    await messageOtherPromise
    expect(listener.mock.calls).toEqual([[1]])
    await workerOther.terminate()
  })
})
