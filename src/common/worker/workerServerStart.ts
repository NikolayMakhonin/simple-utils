import { clockDateReal } from 'src/common/time/clock-date'
import { refuseWorkerConnection } from './helpers'
import type { WorkerConnectRequest, WorkerServerHandler } from './types'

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
 * to the handler of its name, or ends with an error if the name has no handler.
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
    self.addEventListener(
      'message',
      ({ data }: MessageEvent<null | undefined | WorkerConnectRequest>) => {
        onMessage(data)
      },
    )
  }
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
      new Error(
        `[workerServerStart] no handler for connectionName ${connectionName}`,
      ),
    )
  }
}
