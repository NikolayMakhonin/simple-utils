import { describe, expect, it, vi } from 'vitest'
import { Worker } from 'worker_threads'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import { WorkerNode } from './WorkerNode'

const CODE_KEEP_ALIVE = `
  require('worker_threads').parentPort.postMessage('started')
  setInterval(() => {}, 1000)
`

describe('WorkerNode', () => {
  function create(code: string) {
    const nodeWorker = new Worker(code, { eval: true })
    const worker = new WorkerNode(nodeWorker)
    const errors: Error[] = []
    function listener(error: Error) {
      errors.push(error)
    }
    worker.on('error', listener)
    const exited = new Promise<void>(resolve => {
      nodeWorker.once('exit', () => {
        resolve()
      })
    })
    const started = new Promise<void>(resolve => {
      nodeWorker.once('message', () => {
        resolve()
      })
    })
    return { worker, errors, listener, exited, started }
  }

  it('messages go in both directions, and their listeners learn nothing about the exit', async () => {
    const { worker, exited } = create(`
      const { parentPort } = require('worker_threads')
      parentPort.once('message', message => {
        parentPort.postMessage(message)
      })
    `)
    const listener = vi.fn()
    const listenerRemoved = vi.fn()
    worker.on('message', listener)
    worker.on('message', listenerRemoved)
    worker.off('message', listenerRemoved)
    const bytes = new Uint8Array([1, 2])
    worker.postMessage(bytes, [bytes.buffer])
    // The transfer list has moved it
    expect(bytes).toHaveLength(0)
    await exited
    expect(listener.mock.calls).toEqual([[new Uint8Array([1, 2])]])
    expect(listenerRemoved).not.toHaveBeenCalled()
  })

  it('terminate waits for the end of the thread and emits no error', async () => {
    const { worker, errors, started, exited } = create(CODE_KEEP_ALIVE)
    await started
    let isExited = false
    void exited.then(() => {
      isExited = true
    })
    await worker.terminate()
    expect(isExited).toBe(true)
    expect(errors).toEqual([])
  })

  it('exit code 0 emits closed', async () => {
    const { errors, exited } = create('process.exit(0)')
    await exited
    expect(errors).toStrictEqual([
      new WorkerError(
        WorkerErrorType.closed,
        '[WorkerNode] worker exited with code 0',
      ),
    ])
  })

  it('other exit code emits fatalError', async () => {
    const { errors, exited } = create('process.exit(3)')
    await exited
    expect(errors).toStrictEqual([
      new WorkerError(
        WorkerErrorType.fatalError,
        '[WorkerNode] worker exited with code 3',
      ),
    ])
  })

  it('uncaught error emits one fatalError, whose cause is this error, and nothing for the exit after it', async () => {
    const { errors, exited } = create(`throw new TypeError('test error')`)
    await exited
    expect(errors).toHaveLength(1)
    expect(errors[0]).toBeInstanceOf(WorkerError)
    expect(errors[0]).toMatchObject({
      type: WorkerErrorType.fatalError,
      message:
        '[WorkerNode] uncaught error in the worker thread: TypeError: test error',
      cause: { name: 'TypeError', message: 'test error' },
    })
  })

  it('a message that cannot be read gives a WorkerError, whose cause is the error of the thread', async () => {
    const nodeWorker = new Worker(CODE_KEEP_ALIVE, { eval: true })
    const worker = new WorkerNode(nodeWorker)
    const listener = vi.fn()
    const cause = new Error('test error')
    worker.on('messageerror', listener)
    nodeWorker.emit('messageerror', cause)
    worker.off('messageerror', listener)
    nodeWorker.emit('messageerror', cause)
    expect(listener.mock.calls).toEqual([
      [
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerNode] message error: Error: test error',
          { cause },
        ),
      ],
    ])
    await worker.terminate()
  })

  it.each(['process.exit(3)', `throw new Error('test error')`])(
    'off removes the listener before the thread runs: %s',
    async code => {
      const { worker, errors, listener, exited } = create(code)
      const listenerOther = vi.fn()
      worker.on('error', listenerOther)
      expect(worker.off('error', listener)).toBe(worker)
      await exited
      expect(errors).toEqual([])
      expect(listenerOther).toHaveBeenCalledTimes(1)
    },
  )

  it('off of another event or of another listener keeps the listener', async () => {
    const { worker, errors, listener, exited } = create('process.exit(3)')
    worker.on('message', listener)
    worker.off('message', listener)
    worker.off('error', () => {})
    await exited
    expect(errors).toHaveLength(1)
  })

  it('calls a listener once that is added twice, and one call of off removes it', async () => {
    const { worker, errors, listener, exited } = create('process.exit(3)')
    const listenerRemoved = vi.fn()
    expect(worker.on('error', listener)).toBe(worker)
    expect(worker.on('error', listenerRemoved)).toBe(worker)
    worker.on('error', listenerRemoved)
    worker.off('error', listenerRemoved)
    await exited
    expect(errors).toHaveLength(1)
    expect(listenerRemoved).not.toHaveBeenCalled()
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./WorkerNode.ts', import.meta.url),
        new URL('./WorkerBase.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1034)
  })
})
