import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_FUNC } from 'src/common/constants'
import { clockDateReal } from 'src/common/time/clock-date'
import {
  type WorkerConnectRequest,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from './types'
import { workerServerRegister, workerServerStart } from './workerServerStart'

describe('workerServerRegister', () => {
  it('a name of a member of Object.prototype registers like any other name', () => {
    workerServerRegister({ toString: EMPTY_FUNC })
    expect(() => {
      workerServerRegister({ toString: EMPTY_FUNC })
    }).toThrow('handler for connectionName toString already exists')
  })
})

describe('workerServerStart', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** Starts the server, and gives a function that sends this thread a message */
  function start(): (message: unknown) => void {
    const listeners: ((event: { data: unknown }) => void)[] = []
    // A page or a web worker gets its messages through self
    vi.stubGlobal('self', {
      addEventListener(
        type: string,
        listener: (event: { data: unknown }) => void,
      ) {
        expect(type).toBe('message')
        listeners.push(listener)
      },
    })
    workerServerStart()
    expect(listeners).toHaveLength(1)
    return message => {
      listeners[0]({ data: message })
    }
  }

  function createRequest(
    connectionName: string,
    messagePort: MessagePort,
  ): WorkerConnectRequest {
    return {
      type: 'connect',
      connectionName,
      messagePort,
      clockDateRealOffset: null,
      clockDateRealDateMinimum: null,
    }
  }

  it('gives a connection to the handler of its name, and corrects the clock if the connector has done it', () => {
    const updateOffset = vi
      .spyOn(clockDateReal, 'updateOffset')
      .mockReturnValue()
    const handler = vi.fn()
    workerServerRegister({ test: handler, other: EMPTY_FUNC })
    const send = start()
    const { port1 } = new MessageChannel()
    send(createRequest('test', port1))
    expect(handler.mock.calls).toEqual([[port1]])
    expect(updateOffset).not.toHaveBeenCalled()

    send({
      ...createRequest('other', port1),
      clockDateRealOffset: 0,
      clockDateRealDateMinimum: 5,
    })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(updateOffset.mock.calls).toEqual([[0, 5]])
  })

  it('refuses a connection whose name has no handler', async () => {
    const send = start()
    const { port1, port2 } = new MessageChannel()
    const messages: unknown[] = []
    const closed = new Promise<void>(resolve => {
      port2.addEventListener(
        'message',
        ({ data }: MessageEvent<WorkerServerResponse<unknown>>) => {
          messages.push(data)
          if (data.type === WorkerServerResponseType.close) {
            resolve()
          }
        },
      )
      port2.start()
    })
    send(createRequest('missing', port1))
    await closed
    expect(messages).toMatchObject([
      {
        type: WorkerServerResponseType.error,
        error: {
          props: {
            message:
              '[workerServerStart] no handler for connectionName missing',
          },
        },
      },
      { type: WorkerServerResponseType.close },
    ])
  })

  it('leaves alone a message of other code that is not a connect request, such as null', () => {
    const send = start()
    for (const message of [null, undefined, 'text', { type: 'other' }]) {
      expect(() => {
        send(message)
      }).not.toThrow()
    }
  })
})
