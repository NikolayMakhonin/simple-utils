import { describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitObservable } from 'src/common/rx'
import { type WorkerServerResponse, WorkerServerResponseType } from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'
import { WorkerServer, WorkerServerStatus } from './WorkerServer'

const MESSAGE_CONNECTED = { type: WorkerServerResponseType.connected }
const MESSAGE_CLOSE = { type: WorkerServerResponseType.close }

describe('WorkerServer', () => {
  function createServer() {
    const { port1, port2 } = new MessageChannel()
    const messages: unknown[] = []
    const closed = new ManualPromise()
    port2.addEventListener(
      'message',
      ({ data }: MessageEvent<WorkerServerResponse<unknown>>) => {
        messages.push(data)
        if (data.type === WorkerServerResponseType.close) {
          closed.resolve()
        }
      },
    )
    port2.start()
    const server = new WorkerServer<unknown, unknown>({ messagePort: port1 })
    return {
      server,
      portServer: port1,
      portClient: port2,
      /** Closes the server and gives all the messages that the client has got */
      close: async (): Promise<unknown[]> => {
        server.close()
        await closed.promise
        return messages
      },
    }
  }

  it('close() before connect() sends the close message', async () => {
    const { server, close } = createServer()
    expect(await close()).toEqual([MESSAGE_CLOSE])
    expect(server.status).toBe(WorkerServerStatus.closed)
    server.close()
    expect(server.status).toBe(WorkerServerStatus.closed)
  })

  it('connect() tells the client, and throws after the first call', async () => {
    const { server, close } = createServer()
    expect(server.status).toBe(WorkerServerStatus.disconnected)
    server.connect()
    expect(server.status).toBe(WorkerServerStatus.connected)
    expect(() => {
      server.connect()
    }).toThrow('[WorkerServer] cannot connect when status is connected')
    expect(await close()).toEqual([MESSAGE_CONNECTED, MESSAGE_CLOSE])
    expect(() => {
      server.connect()
    }).toThrow('[WorkerServer] cannot connect when status is closed')
  })

  it('emit() throws before connect()', () => {
    const { server } = createServer()
    expect(() => {
      server.emit(MESSAGE_CONNECTED)
    }).toThrow(
      new WorkerError(
        WorkerErrorType.closed,
        '[WorkerServer] cannot emit when status is disconnected',
      ),
    )
  })

  it('sends nothing after close(), neither by emit() nor for a message that cannot be read', () => {
    const { server, portServer } = createServer()
    server.connect()
    server.close()
    const postMessage = vi.spyOn(portServer, 'postMessage')
    server.emit(MESSAGE_CONNECTED)
    // In Node.js, a message that the client has sent before the close can come after it
    portServer.dispatchEvent(new MessageEvent('messageerror'))
    expect(postMessage).not.toHaveBeenCalled()
  })

  it('subscribe() throws after close()', () => {
    const { server } = createServer()
    server.close()
    expect(() => server.subscribe(() => {})).toThrow(
      new WorkerError(
        WorkerErrorType.closed,
        '[WorkerServer] cannot subscribe after close',
      ),
    )
  })

  it('gives the messages of the client to the listeners until they unsubscribe', async () => {
    const { server, portClient, close } = createServer()
    const requests: unknown[] = []
    const unsubscribe = server.subscribe(request => {
      requests.push(request)
    })
    server.connect()
    for (const data of [1, 2]) {
      const received = waitObservable(server)
      portClient.postMessage(data)
      expect(await received).toBe(data)
      unsubscribe()
    }
    expect(requests).toEqual([1])
    await close()
  })

  it('tells the client about a message that cannot be read', async () => {
    const { server, portServer, close } = createServer()
    server.connect()
    portServer.dispatchEvent(new MessageEvent('messageerror'))
    expect(await close()).toMatchObject([
      MESSAGE_CONNECTED,
      {
        type: WorkerServerResponseType.error,
        error: {
          type: 'worker',
          props: {
            type: WorkerErrorType.messageError,
            message: '[WorkerServer] message error',
          },
        },
      },
      MESSAGE_CLOSE,
    ])
  })
})
