import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_FUNC } from 'src/common/constants'
import { clockDateReal } from 'src/common/time/clock-date'
import { getWorkerFatalErrors } from './helpers'
import {
  type WorkerConnectRequest,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from './types'
import { WorkerErrorType } from './WorkerError'
import { workerServerRegister, workerServerStart } from './workerServerStart'

const ORIGIN_OTHER = 'https://other.test'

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

  /**
   * Starts the server in a page of the given origin, and gives a function that sends this page a message. Without a
   * sender, the page itself sends it
   */
  function start(origin = 'https://app.test') {
    const listeners: ((event: unknown) => void)[] = []
    const self = {
      origin,
      addEventListener(type: string, listener: (event: unknown) => void) {
        expect(type).toBe('message')
        listeners.push(listener)
      },
    }
    // The server keeps this subscription for good, and the other test files run in the same page
    const subscribe = vi
      .spyOn(getWorkerFatalErrors(), 'subscribe')
      .mockReturnValue(EMPTY_FUNC)
    vi.stubGlobal('self', self)
    workerServerStart()
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(listeners).toHaveLength(1)
    return (data: unknown, sender?: null | MessageSender) => {
      listeners[0]({ data, source: self, origin, ...sender })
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
          type: 'worker',
          props: {
            type: WorkerErrorType.closed,
            message:
              '[workerServerStart] no handler for connectionName missing',
          },
        },
      },
      { type: WorkerServerResponseType.close },
    ])
  })

  it('a page with an opaque origin serves its own requests', () => {
    const handler = vi.fn()
    workerServerRegister({ opaque: handler })
    const { port1 } = new MessageChannel()
    start('null')(createRequest('opaque', port1))
    expect(handler.mock.calls).toEqual([[port1]])
  })

  it('a page serves a request of another window of its origin', () => {
    const handler = vi.fn()
    workerServerRegister({ sameOrigin: handler })
    const { port1 } = new MessageChannel()
    start('https://app.test')(createRequest('sameOrigin', port1), {
      source: {},
      origin: 'https://app.test',
    })
    expect(handler.mock.calls).toEqual([[port1]])
  })

  it.each([
    [
      'another origin',
      'https://app.test',
      { source: {}, origin: ORIGIN_OTHER },
    ],
    [
      'another origin that is gone already',
      'https://app.test',
      { source: null, origin: ORIGIN_OTHER },
    ],
    // Each sandboxed frame has an origin of its own, but all of them have this text
    ['another opaque origin', 'null', { source: {}, origin: 'null' }],
  ])(
    'a page does not serve a request of a window of %s, and leaves its clock as it is',
    (name, origin, sender) => {
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
      const updateOffset = vi
        .spyOn(clockDateReal, 'updateOffset')
        .mockReturnValue()
      const handler = vi.fn()
      workerServerRegister({ [name]: handler })
      const send = start(origin)
      for (const connectionName of [name, 'missing']) {
        send(
          {
            type: 'connect',
            connectionName,
            messagePort: {},
            clockDateRealOffset: 5,
            clockDateRealDateMinimum: 6,
          },
          sender,
        )
      }
      expect(handler).not.toHaveBeenCalled()
      expect(updateOffset).not.toHaveBeenCalled()
      const warning = `[workerServerStart] a connection request of another origin (${sender.origin}) is ignored`
      expect(consoleWarn.mock.calls).toEqual([[warning], [warning]])
    },
  )

  it('leaves alone a message of other code that is not a connect request, such as null, whoever sends it', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const send = start()
    for (const message of [null, undefined, 'text', { type: 'other' }]) {
      for (const sender of [null, { source: {}, origin: ORIGIN_OTHER }]) {
        expect(() => {
          send(message, sender)
        }).not.toThrow()
      }
    }
    expect(consoleWarn).not.toHaveBeenCalled()
  })
})

/** The properties by which a page knows who has sent a message */
type MessageSender = {
  /** The window that has sent it, or null if this window is gone */
  source: unknown
  origin: string
}
