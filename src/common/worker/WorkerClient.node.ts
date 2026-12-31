import { afterEach, describe, expect, it, vi } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { type IMessagePort, WorkerServerResponseType } from './types'
import { WorkerClient } from './WorkerClient'

// Only the ports of Node.js have the event close
describe('WorkerClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Connects a client and gives the test both ports, and the names of the calls that the connector has got */
  function connectClient() {
    const calls: string[] = []
    const portsWorker: IMessagePort[] = []
    const portsClient: MessagePort[] = []
    let terminate!: () => void
    vi.stubGlobal(
      'MessageChannel',
      class extends MessageChannel {
        constructor() {
          super()
          portsClient.push(this.port2)
        }
      },
    )
    const client = new WorkerClient<unknown, unknown>({
      connectionName: 'test',
      connect: (_connectionName, messagePort, onTerminate) => {
        portsWorker.push(messagePort)
        terminate = onTerminate
        return {
          release() {
            calls.push('release')
          },
          abort() {
            calls.push('abort')
          },
        }
      },
    })
    const connectPromise = client.connect()
    const portClientClosed = new Promise(resolve => {
      portsClient[0].addEventListener('close', resolve)
    })
    return {
      connectPromise,
      calls,
      portWorker: portsWorker[0],
      portClientClosed,
      terminate,
    }
  }

  it('a worker that ends without a message closes the connection, and the connector learns that it is lost', async () => {
    const { connectPromise, calls, portWorker } = connectClient()
    portWorker.close()
    await expect(connectPromise).rejects.toThrow('connection failed')
    expect(calls).toEqual(['abort', 'release'])
  })

  it('a worker that closes the connection before it closes its port is not lost', async () => {
    const { connectPromise, calls, portWorker, portClientClosed } =
      connectClient()
    portWorker.postMessage({ type: WorkerServerResponseType.close })
    portWorker.close()
    await expect(connectPromise).rejects.toThrow('connection failed')
    await portClientClosed
    expect(calls).toEqual(['release'])
  })

  it('the client closes its port if the connector has ended the worker', async () => {
    const { connectPromise, calls, portWorker, terminate } = connectClient()
    // The two ports of a channel close together
    const portWorkerClosed = new Promise(resolve => {
      portWorker.addEventListener('close', resolve)
    })
    terminate()
    await expect(connectPromise).rejects.toThrow('connection failed')
    await portWorkerClosed
    expect(calls).toEqual(['release'])
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./WorkerClient.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(2495)
  })
})
