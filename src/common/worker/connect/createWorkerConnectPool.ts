import type {
  IMessagePort,
  IWorker,
  WorkerConnect,
  WorkerConnectRequest,
} from '../types'
import { refuseWorkerConnection } from '../helpers'
import type { PromiseLikeOrValue } from 'src/common/types'
import { clockDateReal } from 'src/common/time/clock-date'

export type WorkerConnectPoolOptions = {
  /**
   * Creates the worker of the index: the smallest index from 0 that no other worker
   * of the pool holds, so the indexes stay below maxCount, and a worker created
   * after the pool ended another one can get the index of that one.
   * The worker must set up the message handler synchronously upon creation,
   * otherwise the first messages may be lost.
   */
  createWorker: (index: number) => PromiseLikeOrValue<IWorker>
  /** The most workers that the pool creates, an integer >= 1 */
  maxCount: number
}

export type WorkerConnectPool = {
  connect: WorkerConnect
  /**
   * Ends every worker of the pool and every connection, also those that wait for a worker.
   * A later connection starts a new worker
   */
  terminate(): Promise<void>
}

type PoolWorker = {
  /** The index that createWorker got for this worker */
  readonly index: number
  readonly worker: Promise<IWorker>
  /** The connection that the worker serves. Null while the worker is free */
  connection: PoolConnection | null
}

type PoolConnection = {
  readonly connectionName: string
  readonly messagePort: IMessagePort
  /**
   * Tells the connection that the pool ended it,
   * with the error of its worker when an error ended the worker
   */
  readonly onTerminate: (error?: unknown) => void
}

/**
 * Like a thread pool, but for connections: up to maxCount workers serve
 * one connection each at a time. The other connections wait in a queue,
 * in the order in which they came, until a worker is free.
 * Connections that follow one another go to one worker,
 * and the pool creates another worker exclusively when none is free.
 *
 * A connection keeps its worker until its release. So code that holds a connection
 * must not wait for another connection of the same pool. If every worker is held so,
 * none of them ever becomes free, and the code waits forever.
 *
 * The cancel of a connection ends its worker at once, which stops the operation
 * and frees its memory. A connection that is cancelled in the queue leaves it.
 * A worker that reports an error is ended too, and its connection ends
 * with this error instead of waiting for a worker that is dead or broken.
 * A connection whose worker fails to start ends with the error of the start.
 * After the end of a worker, the next connections go to the other workers
 * or to a new one
 */
export function createWorkerConnectPool(
  options: WorkerConnectPoolOptions,
): WorkerConnectPool {
  if (!Number.isInteger(options.maxCount) || options.maxCount < 1) {
    throw new Error(
      `[createWorkerConnectPool] maxCount (${options.maxCount}) should be an integer >= 1`,
    )
  }
  const workers: PoolWorker[] = []
  /** The connections that wait for a worker, in the order in which they came */
  const queue = new Set<PoolConnection>()

  /**
   * Gives the first connection of the queue to a free worker,
   * or to a new one while the pool has fewer than maxCount
   */
  function connectNext(): void {
    const connection = queue.values().next().value
    if (connection == null) {
      return
    }
    const poolWorker =
      findWorker(null) ??
      (workers.length < options.maxCount ? createPoolWorker() : null)
    if (poolWorker == null) {
      return
    }
    queue.delete(connection)
    poolWorker.connection = connection
    void sendConnectRequest(poolWorker.worker, connection)
  }

  /** Finds the worker that serves the connection, or for null a free worker */
  function findWorker(connection: PoolConnection | null): PoolWorker | null {
    for (let i = 0, len = workers.length; i < len; i++) {
      if (workers[i].connection === connection) {
        return workers[i]
      }
    }
    return null
  }

  function createPoolWorker(): PoolWorker {
    // The workers stay sorted by index, so the first position whose worker
    // has another index is the index that an ended worker left free
    let index = 0
    while (index < workers.length && workers[index].index === index) {
      index++
    }
    const poolWorker: PoolWorker = {
      index,
      worker: createWorker(index),
      connection: null,
    }
    workers.splice(index, 0, poolWorker)
    poolWorker.worker.then(
      worker => {
        // An error of a worker is a failure that must never happen.
        // After it the worker is dead, as after a failed load of its script,
        // or in a state that nothing can trust.
        // So the pool ends it at once, and its call fails with its error
        // instead of waiting for it
        function onError(error: Error) {
          worker.off('error', onError)
          endWorker(poolWorker, error)
        }
        worker.on('error', onError)
      },
      () => {
        // A worker that failed to start serves no connection, so it leaves the pool.
        // Its connection gets the error from sendConnectRequest
        removeWorker(poolWorker)
        connectNext()
      },
    )
    return poolWorker
  }

  /**
   * Turns an error that createWorker throws into a rejection, which reaches
   * the connection that the worker is for. Thrown on, it would reach the code that
   * has made room for this worker, such as the release of another connection
   */
  async function createWorker(index: number): Promise<IWorker> {
    return options.createWorker(index)
  }

  /**
   * Ends the worker with the connection that it serves,
   * and gives its place to the next connection
   */
  function endWorker(poolWorker: PoolWorker, error?: unknown): void {
    removeWorker(poolWorker)
    void terminateWorker(poolWorker, error)
    connectNext()
  }

  /**
   * Ends a connection that still waits for a worker, because no worker can close it.
   * A connection that neither waits nor has a worker ended with its worker
   */
  function endQueued(connection: PoolConnection): void {
    if (queue.delete(connection)) {
      // A connector must not call onTerminate inside release and abort
      queueMicrotask(() => {
        connection.onTerminate()
      })
    }
  }

  /**
   * Takes the worker out of the pool, so that no new connection goes to it.
   * Does nothing for a worker that has left the pool already, because one
   * that the pool ended can still fail to start or report an error
   */
  function removeWorker(poolWorker: PoolWorker): void {
    const index = workers.indexOf(poolWorker)
    if (index >= 0) {
      workers.splice(index, 1)
    }
  }

  return {
    connect(
      connectionName: string,
      messagePort: IMessagePort,
      onTerminate: (error?: unknown) => void,
    ) {
      const connection: PoolConnection = {
        connectionName,
        messagePort,
        onTerminate,
      }
      queue.add(connection)
      connectNext()
      return {
        release() {
          const poolWorker = findWorker(connection)
          if (poolWorker) {
            poolWorker.connection = null
            connectNext()
          } else {
            endQueued(connection)
          }
        },
        abort() {
          const poolWorker = findWorker(connection)
          if (poolWorker) {
            endWorker(poolWorker)
          } else {
            endQueued(connection)
          }
        },
      }
    },

    async terminate() {
      queue.forEach(endQueued)
      const promise = Promise.all(
        workers.map(poolWorker => terminateWorker(poolWorker)),
      )
      workers.length = 0
      await promise
    },
  }
}

/**
 * Sends the worker, once it is created, the request to open a connection through the port,
 * or refuses the connection with the error that stopped the creation of the worker
 */
async function sendConnectRequest(
  workerPromise: Promise<IWorker>,
  { connectionName, messagePort }: PoolConnection,
): Promise<void> {
  let worker: IWorker
  try {
    worker = await workerPromise
  } catch (error) {
    refuseWorkerConnection(messagePort, error)
    return
  }
  const request: WorkerConnectRequest = {
    type: 'connect',
    connectionName,
    messagePort,
    clockDateRealOffset: clockDateReal.offset,
    clockDateRealDateMinimum: clockDateReal.dateMinimum,
  }
  worker.postMessage(request, [messagePort])
}

/**
 * Ends the worker, then tells its connection that the worker ended,
 * because the worker can no longer close it.
 * The connection gets the error that ended the worker, when there is one.
 * It learns of the end after the call that ended the worker returns,
 * because a client can cancel inside the handling of an event of its connection
 */
async function terminateWorker(
  poolWorker: PoolWorker,
  error?: unknown,
): Promise<void> {
  try {
    let worker: IWorker
    try {
      worker = await poolWorker.worker
    } catch {
      // A worker that failed to start runs nothing to end
      return
    }
    await worker.terminate()
  } finally {
    poolWorker.connection?.onTerminate(error)
  }
}
