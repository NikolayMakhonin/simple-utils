import { afterEach, describe, expect, it } from 'vitest'
import type { WorkerConnectRequest } from './types'

const SERVER_URL = new URL('./workerServerStart.ts', import.meta.url).href
const CLOCK_URL = new URL('../time/clock-date/index.ts', import.meta.url).href

// A page that serves connections. It tells the test what happens to it, and the offset of its clock at that moment
const HTML_SERVER = `<script type="module">
  import { clockDateReal } from ${JSON.stringify(CLOCK_URL)}
  import { workerServerRegister, workerServerStart } from ${JSON.stringify(SERVER_URL)}

  function tell(event) {
    parent.postMessage({ event, offset: clockDateReal.offset }, '*')
  }
  console.warn = tell
  workerServerRegister({ test: () => tell('served') })
  workerServerStart()
  tell('started')
</script>`

// A page of another site. It does not know which window serves connections, so it tries each one beside it
const HTML_ATTACK = `<script>
  for (let i = 0; i < parent.length; i++) {
    const { port1 } = new MessageChannel()
    parent[i].postMessage(
      {
        type: 'connect',
        connectionName: 'test',
        messagePort: port1,
        clockDateRealOffset: 5,
        clockDateRealDateMinimum: null,
      },
      '*',
      [port1],
    )
  }
</script>`

const OFFSET_OWN = 3_600_000

describe('workerServerStart', () => {
  const frames: HTMLIFrameElement[] = []

  afterEach(() => {
    for (const frame of frames.splice(0)) {
      frame.remove()
    }
  })

  function openFrame(html: string, sandbox?: null | string): Window {
    const frame = document.createElement('iframe')
    if (sandbox != null) {
      frame.setAttribute('sandbox', sandbox)
    }
    frame.srcdoc = html
    document.body.append(frame)
    frames.push(frame)
    return frame.contentWindow!
  }

  /** Gives the next message of the window */
  function waitMessage(source: Window): Promise<unknown> {
    return new Promise(resolve => {
      function onMessage(event: MessageEvent<unknown>): void {
        if (event.origin === self.origin && event.source === source) {
          window.removeEventListener('message', onMessage)
          resolve(event.data)
        }
      }
      window.addEventListener('message', onMessage)
    })
  }

  it('a frame of another origin reaches neither the functions nor the clock of a page, while a window of its own origin does', async () => {
    const server = openFrame(HTML_SERVER)
    expect(await waitMessage(server)).toEqual({
      event: 'started',
      offset: null,
    })

    const attacked = waitMessage(server)
    // Without `allow-same-origin`, the browser gives the frame an origin of its own
    openFrame(HTML_ATTACK, 'allow-scripts')
    expect(await attacked).toEqual({
      event:
        '[workerServerStart] a connection request of another origin (null) is ignored',
      offset: null,
    })

    const served = waitMessage(server)
    const { port1 } = new MessageChannel()
    const request: WorkerConnectRequest = {
      type: 'connect',
      connectionName: 'test',
      messagePort: port1,
      clockDateRealOffset: OFFSET_OWN,
      clockDateRealDateMinimum: null,
    }
    server.postMessage(request, self.origin, [port1])
    expect(await served).toEqual({
      event: 'served',
      offset: expect.closeTo(OFFSET_OWN, -2) as number,
    })
  })
})
