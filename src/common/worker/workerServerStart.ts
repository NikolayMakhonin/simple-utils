import { EMPTY_FUNC } from 'src/common/constants'
import { clockDateReal } from 'src/common/time/clock-date'
import {
  getWorkerFatalErrors,
  isWebWorker,
  refuseWorkerConnection,
} from './helpers'
import type { WorkerConnectRequest, WorkerServerHandler } from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'

/** The handlers of this thread by the names of their connections */
const workerServerHandlers = new Map<string, WorkerServerHandler>()

/** Handlers by the names of the connections that they serve */
export type WorkerServerRegisterOptions = Record<string, WorkerServerHandler>

/** Adds handlers for workerServerStart. Throws if the thread has a handler for one of the names already */
export function workerServerRegister(
  handlers: WorkerServerRegisterOptions,
): void {
  for (const [connectionName, handler] of Object.entries(handlers)) {
    if (workerServerHandlers.has(connectionName)) {
      throw new Error(
        `[workerServerRegister] handler for connectionName ${connectionName} already exists`,
      )
    }
    workerServerHandlers.set(connectionName, handler)
  }
}

/**
 * Lets this thread serve connections, like the method listen of a server. A connection that another thread asks for goes
 * to the handler of its name, or ends with an error if the name has no handler. A page serves only the windows of its own
 * origin, because any other site can send it messages too.
 * Call it once per thread. After a second call, each connection would be served twice
 */
export function workerServerStart(): void {
  // Not by isWebWorker(), because a page gets its messages in the same way as a web worker
  if (typeof self === 'undefined') {
    void import('worker_threads').then(({ parentPort }) => {
      // The main thread has no parent
      parentPort?.on('message', onMessage)
    })
  } else {
    // A web worker goes on after a rejection that nothing handles, and the thread that has created it learns nothing of
    // it. While getWorkerFatalErrors has a listener, it throws each such rejection as an uncaught error, which reaches
    // that thread. An open connection has a listener. This one is for the time between the connections
    getWorkerFatalErrors().subscribe(EMPTY_FUNC)
    self.addEventListener(
      'message',
      ({
        data,
        source,
        origin,
      }: MessageEvent<null | undefined | WorkerConnectRequest>) => {
        if (data?.type === 'connect' && isOtherOrigin(source, origin)) {
          console.warn(
            `[workerServerStart] a connection request of another origin (${origin}) is ignored`,
          )
          return
        }
        onMessage(data)
      },
    )
  }
}

/**
 * Tells whether a message with this source and origin comes from a window of another origin. Any site that has opened a
 * page, or shows it in a frame, can send it messages. Through a connection, the site would call the functions of the page
 */
function isOtherOrigin(
  source: MessageEventSource | null,
  origin: string,
): boolean {
  // Only the thread that has created a web worker can send it messages, and these have neither a source nor an origin
  if (isWebWorker() || source === self) {
    return false
  }
  // Each sandboxed frame has an origin of its own, but the text of all these origins is `null`. A missing source does not
  // mean the page itself, because a frame that is removed right after it has sent a message leaves none
  return origin !== self.origin || origin === 'null'
}

function onMessage(data: null | undefined | WorkerConnectRequest): void {
  // Other code can send messages of its own to this thread, such as null
  if (data?.type !== 'connect') {
    return
  }
  const {
    connectionName,
    messagePort,
    clockDateRealOffset,
    clockDateRealDateMinimum,
  } = data
  if (clockDateRealOffset != null) {
    clockDateReal.updateOffset(clockDateRealOffset, clockDateRealDateMinimum)
  }
  const handler = workerServerHandlers.get(connectionName)
  if (handler) {
    handler(messagePort)
  } else {
    refuseWorkerConnection(
      messagePort,
      new WorkerError(
        WorkerErrorType.closed,
        `[workerServerStart] no handler for connectionName ${connectionName}`,
      ),
    )
  }
}
