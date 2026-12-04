import type {
  IMessagePort,
  WorkerConnectRequest,
  WorkerServerHandler,
} from './types'
import { refuseWorkerConnection } from './helpers'
import { clockDateReal } from 'src/common/time/clock-date'

const workerServerHandlers = new Map<string, WorkerServerHandler>()

export type WorkerServerRegisterOptions = Record<
  string,
  (messagePort: IMessagePort) => void
>

export function workerServerRegister(handlers: WorkerServerRegisterOptions) {
  for (const connectionName in handlers) {
    if (Object.prototype.hasOwnProperty.call(handlers, connectionName)) {
      if (workerServerHandlers.has(connectionName)) {
        throw new Error(
          `[workerServerRegister] handler for connectionName ${connectionName} already exists`,
        )
      }
      workerServerHandlers.set(connectionName, handlers[connectionName])
    }
  }
}

/**
 * Like listen of a server, serves the connections that connectors request
 * from this thread, by the handlers of workerServerRegister.
 * Call it once per thread. Each call adds a listener of the messages of the thread.
 * With two listeners, each connection is served twice
 */
export function workerServerStart() {
  function onMessage(data: WorkerConnectRequest | null | undefined) {
    // The channel can also carry the messages of other code, such as null,
    // for which a read of a field would throw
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
    if (!handler) {
      refuseWorkerConnection(
        messagePort,
        new Error(
          `[workerServerStart] no handler for connectionName ${connectionName}`,
        ),
      )
      return
    }
    handler(messagePort)
  }

  // Checks self instead of isWebWorker(), because a page also has self.
  // A page receives messages through the message event of self, as a web worker does
  if (typeof self !== 'undefined') {
    self.addEventListener('message', (event: MessageEvent) => {
      onMessage(event.data)
    })
  } else {
    import('worker_threads').then(({ isMainThread, parentPort }) => {
      if (isMainThread) {
        return
      }
      parentPort!.on('message', onMessage)
    })
  }
}
