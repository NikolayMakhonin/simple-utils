import { describe, expect, it, vi } from 'vitest'
import { waitObservable } from 'src/common/rx'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { WorkerServerRequestType, WorkerServerResponseType } from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'
import { WorkerServer } from './WorkerServer'

describe('WorkerServer', () => {
  it('an uncaught error of the thread goes to the client and to the listeners until the close', async () => {
    const { port1, port2 } = new MessageChannel()
    const server = new WorkerServer<unknown, unknown>({ messagePort: port1 })
    const listener = vi.fn()
    server.subscribe(listener)
    server.connect()

    const messagePromise = new Promise(resolve => {
      port2.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
        if ((data as { type: string }).type === 'error') {
          resolve(data)
        }
      })
      port2.start()
    })
    process.emit('uncaughtExceptionMonitor', 'text' as unknown as Error)
    const error = new WorkerError(
      WorkerErrorType.fatalError,
      '[getWorkerFatalErrors] uncaught error: text',
      { cause: 'text' },
    )
    expect(listener.mock.calls).toEqual([
      [{ type: WorkerServerRequestType.error, error }],
    ])
    expect(await messagePromise).toMatchObject({
      type: WorkerServerResponseType.error,
      error: { type: 'worker', props: { message: error.message } },
    })

    server.close()
    process.emit('uncaughtExceptionMonitor', 'text' as unknown as Error)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('a client that closes its port without a message asks for the close', async () => {
    const { port1, port2 } = new MessageChannel()
    const server = new WorkerServer<unknown, unknown>({ messagePort: port1 })
    server.connect()
    const requestPromise = waitObservable(server)
    port2.close()
    expect(await requestPromise).toEqual({
      type: WorkerServerRequestType.close,
    })
    server.close()
  })

  it('close() closes the port', async () => {
    const { port1, port2 } = new MessageChannel()
    // The two ports of a channel close together
    const portClientClosed = new Promise(resolve => {
      port2.addEventListener('close', resolve)
      port2.start()
    })
    new WorkerServer<unknown, unknown>({ messagePort: port1 }).close()
    expect(await portClientClosed).toMatchObject({ type: 'close' })
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./WorkerServer.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(1416)
  })
})
