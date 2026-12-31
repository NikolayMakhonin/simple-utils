import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitObservable } from 'src/common/rx'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { refuseWorkerConnection } from './helpers'
import { serializeError } from './serializeError'
import {
  type IMessagePort,
  WorkerClientRequestType,
  type WorkerClientResponse,
  WorkerClientResponseType,
  WorkerClientStatus,
  type WorkerConnect,
  type WorkerServerRequest,
  WorkerServerRequestType,
  WorkerServerResponseType,
} from './types'
import { WorkerClient } from './WorkerClient'
import { WorkerError, WorkerErrorType } from './WorkerError'
import { WorkerServer } from './WorkerServer'

describe('WorkerClient', () => {
  const servers: WorkerServer<unknown, unknown>[] = []

  afterEach(() => {
    vi.unstubAllGlobals()
    // A connected server listens to the errors of the page, and the other test files run in the same page
    for (const server of servers.splice(0)) {
      server.close()
    }
  })

  /** Creates a client whose connector gives the port of the worker to `serve` */
  function createClientOf(
    serve: (messagePort: IMessagePort) => void,
    abortSignal?: null | IAbortSignalFast,
  ) {
    const release = vi.fn()
    const abort = vi.fn()
    const connect = vi.fn<WorkerConnect>((_connectionName, messagePort) => {
      serve(messagePort)
      return { release, abort }
    })
    const client = new WorkerClient<unknown, unknown>({
      connectionName: 'test',
      connect,
      abortSignal,
    })
    const events: WorkerClientResponse<unknown>[] = []
    client.subscribe(event => {
      events.push(event)
    })
    return {
      client,
      connect,
      release,
      abort,
      events,
      /** Does what a connector does after it has ended the worker */
      terminate: (error?: null | WorkerError) => {
        connect.mock.calls[0][2](error)
      },
    }
  }

  /**
   * Creates a client whose connection a WorkerServer of this thread serves. The server closes the connection only when a
   * test tells it to do so
   */
  function createClient(abortSignal?: null | IAbortSignalFast) {
    let server!: WorkerServer<unknown, unknown>
    const requests: WorkerServerRequest<unknown>[] = []
    const result = createClientOf(messagePort => {
      server = new WorkerServer<unknown, unknown>({ messagePort })
      servers.push(server)
      server.subscribe(request => {
        requests.push(request)
      })
      server.connect()
    }, abortSignal)
    return { ...result, requests, getServer: () => server }
  }

  /** Gives a list that gets the own port of each client that connects after this call */
  function stubClientPorts(): MessagePort[] {
    const ports: MessagePort[] = []
    vi.stubGlobal(
      'MessageChannel',
      class extends MessageChannel {
        constructor() {
          super()
          ports.push(this.port2)
        }
      },
    )
    return ports
  }

  function status(value: WorkerClientStatus): WorkerClientResponse<unknown> {
    return { type: WorkerClientResponseType.status, status: value }
  }

  function errorEvent(error: unknown): WorkerClientResponse<unknown> {
    return { type: WorkerClientResponseType.error, error }
  }

  async function waitClosed(
    client: WorkerClient<unknown, unknown>,
  ): Promise<void> {
    await waitObservable(
      client,
      event =>
        event.type === WorkerClientResponseType.status &&
        event.status === WorkerClientStatus.closed,
    )
  }

  it('connects once, and close() releases the worker at once and waits for its answer', async () => {
    const { client, connect, release, abort, events, requests, getServer } =
      createClient()
    expect(client.status).toBe(WorkerClientStatus.disconnected)
    const connectPromise = client.connect()
    expect(client.status).toBe(WorkerClientStatus.connecting)
    await client.connect()
    await connectPromise
    expect(client.status).toBe(WorkerClientStatus.connected)
    expect(connect).toHaveBeenCalledTimes(1)
    expect(connect.mock.calls[0][0]).toBe('test')

    void client.close()
    expect(release).toHaveBeenCalledTimes(1)
    await waitObservable(getServer())
    expect(client.status).toBe(WorkerClientStatus.closing)
    // Also waits for the answer
    const closePromise = client.close()
    expect(requests).toEqual([{ type: WorkerServerRequestType.close }])
    getServer().close()
    await closePromise
    expect(client.status).toBe(WorkerClientStatus.closed)
    expect(release).toHaveBeenCalledTimes(1)
    expect(abort).not.toHaveBeenCalled()
    expect(events).toEqual([
      status(WorkerClientStatus.connecting),
      status(WorkerClientStatus.connected),
      status(WorkerClientStatus.closing),
      status(WorkerClientStatus.closed),
    ])
  })

  it('data goes in both directions, and the objects of the transfer list are moved', async () => {
    const { client, getServer } = createClient()
    await client.connect()
    const requestPromise = waitObservable(getServer())
    const request = new Uint8Array([1, 2])
    client.emit({
      type: WorkerClientRequestType.data,
      data: { data: request, transferList: [request.buffer] },
    })
    expect(request).toHaveLength(0)
    expect(await requestPromise).toMatchObject({
      type: WorkerServerRequestType.data,
      data: { data: new Uint8Array([1, 2]) },
    })

    const responsePromise = waitObservable(client)
    const response = new Uint8Array([3, 4])
    getServer().emit({
      type: WorkerServerResponseType.data,
      data: { data: response, transferList: [response.buffer] },
    })
    expect(response).toHaveLength(0)
    expect(await responsePromise).toMatchObject({
      type: WorkerClientResponseType.data,
      data: { data: new Uint8Array([3, 4]) },
    })
  })

  it('emit sends a request without data too', async () => {
    const { client, getServer } = createClient()
    await client.connect()
    const requestPromise = waitObservable(getServer())
    client.emit({ type: WorkerClientRequestType.close })
    expect(await requestPromise).toEqual({
      type: WorkerServerRequestType.close,
    })
  })

  it('emit throws before the connection is open, and sends nothing after close()', async () => {
    const ports = stubClientPorts()
    const { client, getServer } = createClient()
    const request = {
      type: WorkerClientRequestType.data,
      data: { data: 'request' },
    }
    function checkThrows(value: WorkerClientStatus): void {
      expect(client.status).toBe(value)
      expect(() => {
        client.emit(request)
      }).toThrow(
        new WorkerError(
          WorkerErrorType.closed,
          `[WorkerClient] cannot emit when status is ${value}`,
        ),
      )
    }
    checkThrows(WorkerClientStatus.disconnected)
    const connectPromise = client.connect()
    checkThrows(WorkerClientStatus.connecting)
    await connectPromise

    const postMessage = vi.spyOn(ports[0], 'postMessage')
    const closePromise = client.close()
    await waitObservable(getServer())
    expect(client.status).toBe(WorkerClientStatus.closing)
    client.emit(request)
    getServer().close()
    await closePromise
    expect(client.status).toBe(WorkerClientStatus.closed)
    client.emit(request)
    expect(postMessage.mock.calls).toEqual([
      [{ type: WorkerClientRequestType.close }],
    ])
  })

  it('a client that is closed or cancelled before connect() opens no connection', async () => {
    async function check({
      client,
      connect,
      events,
    }: ReturnType<typeof createClient>): Promise<void> {
      await expect(client.connect()).rejects.toThrow(
        new WorkerError(
          WorkerErrorType.closed,
          '[WorkerClient] cannot connect after close',
        ),
      )
      expect(client.status).toBe(WorkerClientStatus.closed)
      expect(events).toEqual([status(WorkerClientStatus.closed)])
      expect(connect).not.toHaveBeenCalled()
    }

    const clientClosed = createClient()
    void clientClosed.client.close()
    await check(clientClosed)

    const abortController = new AbortControllerFast()
    abortController.abort()
    await check(createClient(abortController.signal))
  })

  it('an abort releases the worker when the worker closes the connection', async () => {
    const abortController = new AbortControllerFast()
    const { client, release, abort, getServer } = createClient(
      abortController.signal,
    )
    await client.connect()
    const closeRequest = waitObservable(getServer())
    const closed = waitClosed(client)
    abortController.abort()
    expect(await closeRequest).toEqual({ type: WorkerServerRequestType.close })
    expect(abort).toHaveBeenCalledTimes(1)
    expect(release).not.toHaveBeenCalled()

    getServer().close()
    await closed
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('an abort right after connect() reaches the connector', async () => {
    const abortController = new AbortControllerFast()
    const { client, abort } = createClient(abortController.signal)
    const connected = client.connect()
    abortController.abort()
    expect(abort).toHaveBeenCalledTimes(1)
    await connected
  })

  it('abort() tells the connector that the worker can still run, and releases the worker when the worker closes the connection', async () => {
    const { client, release, abort, getServer } = createClient()
    await client.connect()
    const closeRequest = waitObservable(getServer())
    const aborted = client.abort()
    expect(await closeRequest).toEqual({ type: WorkerServerRequestType.close })
    expect(abort).toHaveBeenCalledTimes(1)
    expect(release).not.toHaveBeenCalled()

    getServer().close()
    await aborted
    expect(client.status).toBe(WorkerClientStatus.closed)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('close() ends the subscription to the abort signal', async () => {
    const abortSignal = new AbortSignalMock()
    const { client } = createClient(abortSignal)
    await client.connect()
    expect(abortSignal.subscriptionCount).toBe(1)
    void client.close()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('abort() before connect() closes the client and ends the subscription to the abort signal', async () => {
    const abortSignal = new AbortSignalMock()
    const { client, connect, events } = createClient(abortSignal)
    expect(abortSignal.subscriptionCount).toBe(1)
    await client.abort()
    expect(client.status).toBe(WorkerClientStatus.closed)
    expect(events).toEqual([status(WorkerClientStatus.closed)])
    expect(connect).not.toHaveBeenCalled()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('the listeners learn about the close after the release of the worker', async () => {
    const { client, release, abort, events, getServer } = createClient()
    await client.connect()
    const releaseCounts: number[] = []
    client.subscribe(() => {
      releaseCounts.push(release.mock.calls.length)
    })
    const closed = waitClosed(client)
    getServer().close()
    await closed
    expect(releaseCounts).toEqual([1])
    expect(abort).not.toHaveBeenCalled()
    await client.close()
    expect(release).toHaveBeenCalledTimes(1)
    expect(events).toEqual([
      status(WorkerClientStatus.connecting),
      status(WorkerClientStatus.connected),
      status(WorkerClientStatus.closed),
    ])
  })

  it('a connector that ends the worker closes the connection', async () => {
    const abortController = new AbortControllerFast()
    const { client, release, events, terminate } = createClient(
      abortController.signal,
    )
    await client.connect()
    events.length = 0
    abortController.abort()
    terminate()
    expect(client.status).toBe(WorkerClientStatus.closed)
    expect(release).toHaveBeenCalledTimes(1)
    expect(events).toEqual([status(WorkerClientStatus.closed)])
  })

  it('a connector that ends the worker with an error gives the error before the close', async () => {
    const { client, events, terminate } = createClient()
    await client.connect()
    events.length = 0
    const error = new WorkerError(
      WorkerErrorType.fatalError,
      '[test] worker failed',
    )
    terminate(error)
    // A notice after the close changes nothing
    terminate(
      new WorkerError(WorkerErrorType.closed, '[test] notice after the close'),
    )
    expect(events).toEqual([
      errorEvent(error),
      status(WorkerClientStatus.closed),
    ])
  })

  it('connect() rejects if the worker refuses the connection', async () => {
    const error = new WorkerError(WorkerErrorType.closed, '[test] refused')
    const { client, release, events } = createClientOf(messagePort => {
      refuseWorkerConnection(messagePort, error)
    })
    await expect(client.connect()).rejects.toThrow(
      new WorkerError(
        WorkerErrorType.closed,
        '[WorkerClient] connection failed; status: closed',
      ),
    )
    const { name, type, message } = error
    expect(events).toMatchObject([
      status(WorkerClientStatus.connecting),
      errorEvent({ name, type, message }),
      status(WorkerClientStatus.closed),
    ])
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('a connector that throws ends the connection with a WorkerError, whose cause is its error', async () => {
    const abortSignal = new AbortSignalMock()
    const cause = new Error('[test] connect failed')
    const { client, events } = createClientOf(() => {
      throw cause
    }, abortSignal)
    const error = new WorkerError(
      WorkerErrorType.closed,
      '[WorkerClient] connector failed: Error: [test] connect failed',
      { cause },
    )
    await expect(client.connect()).rejects.toEqual(error)
    expect(events).toEqual([
      status(WorkerClientStatus.connecting),
      errorEvent(error),
      status(WorkerClientStatus.closed),
    ])
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('a fatal error of the worker reaches the connector before the listeners', async () => {
    const { client, abort, getServer } = createClient()
    await client.connect()
    const abortCounts: number[] = []
    client.subscribe(() => {
      abortCounts.push(abort.mock.calls.length)
    })
    for (const error of [
      new Error('[test] error of a function'),
      new WorkerError(WorkerErrorType.closed, '[test] error of a connection'),
      new WorkerError(WorkerErrorType.fatalError, '[test] error of the worker'),
    ]) {
      const received = waitObservable(client)
      getServer().emit({
        type: WorkerServerResponseType.error,
        error: serializeError(error),
      })
      expect(await received).toMatchObject({
        type: WorkerClientResponseType.error,
        error: { message: error.message },
      })
    }
    expect(abortCounts).toEqual([0, 0, 1])
  })

  it('a fatal error after close() only reaches the listeners', async () => {
    const { client, abort, events, getServer } = createClient()
    await client.connect()
    events.length = 0
    const closePromise = client.close()
    const error = new WorkerError(
      WorkerErrorType.fatalError,
      '[test] error of the worker',
    )
    getServer().emit({
      type: WorkerServerResponseType.error,
      error: serializeError(error),
    })
    getServer().close()
    await closePromise
    expect(events).toMatchObject([
      status(WorkerClientStatus.closing),
      {
        type: WorkerClientResponseType.error,
        error: { message: error.message },
      },
      status(WorkerClientStatus.closed),
    ])
    expect(abort).not.toHaveBeenCalled()
  })

  it('gives an error for a message that it does not know or cannot read', async () => {
    const ports = stubClientPorts()
    const { client, terminate } = createClientOf(messagePort => {
      messagePort.postMessage({ type: 'other' })
    })
    const receivedOther = waitObservable(
      client,
      event => event.type === WorkerClientResponseType.error,
    )
    const connectPromise = client.connect()
    expect(await receivedOther).toEqual(
      errorEvent(
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerClient] unexpected message: {"type":"other"}',
        ),
      ),
    )

    const receivedUnreadable = waitObservable(client)
    ports[0].dispatchEvent(new MessageEvent('messageerror'))
    expect(await receivedUnreadable).toEqual(
      errorEvent(
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerClient] message error',
        ),
      ),
    )
    terminate()
    await expect(connectPromise).rejects.toThrow('connection failed')
  })
})
