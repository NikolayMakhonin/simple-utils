import { clockDateReal } from 'src/common/time/clock-date'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import type { IWorker } from '../create/types'
import { refuseWorkerConnection } from '../helpers'
import type {
  IMessagePort,
  WorkerConnect,
  WorkerConnection,
  WorkerConnectRequest,
} from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'

export type WorkerConnectPoolOptions = {
  /**
   * Creates a new worker. Its index is the smallest one from 0 that no other worker of the pool has. So it is below
   * maxCount, and it can be the index of a worker that has ended.
   * The script of a web worker should call workerServerStart before its first await. If it waits longer than that, the
   * messages that come meanwhile are lost
   */
  createWorker: (index: number) => PromiseLikeOrValue<IWorker>
  /** The largest number of workers at the same time, an integer of at least 1 */
  maxCount: number
}

export type WorkerConnectPool = {
  connect: WorkerConnect
  /**
   * Ends all workers and all connections, also those that wait for a worker. The next connection starts a new worker
   */
  terminate(): Promise<void>
}

type PoolWorker = {
  readonly index: number
  readonly worker: Promise<IWorker>
  /** Null while the worker is free */
  connection: PoolConnection | null
}

/** What a connector gets for a connection */
type PoolConnection = {
  readonly connectionName: string
  readonly messagePort: IMessagePort
  readonly onTerminate: (error?: null | WorkerError) => void
}

/**
 * Like a thread pool, but for connections. Each worker serves one connection at a time. If no worker is free, the pool
 * creates one more, up to maxCount. When all of them are in use, the next connections wait in a queue, and get the free
 * workers in the order in which they have come.
 *
 * A connection keeps its worker until its release. So code that holds a connection must not wait for another connection
 * of the same pool. If all the workers are held in this way, all of this code waits for ever.
 *
 * An abort of a connection ends its worker at once, which stops the work and frees its memory. A connection that still
 * waits in the queue only leaves the queue.
 * An error that nothing in the worker has caught ends the worker too, because nothing can trust it any more. Its
 * connection then ends with this error. A connection whose worker fails to start ends with the error of the start. If the
 * worker has no connection at that moment, the error goes to the console
 */
export function createWorkerConnectPool(
  options: WorkerConnectPoolOptions,
): WorkerConnectPool {
  const { maxCount } = options
  if (!Number.isInteger(maxCount) || maxCount < 1) {
    throw new Error(
      `[createWorkerConnectPool] maxCount (${maxCount}) should be an integer >= 1`,
    )
  }
  const pool = new ConnectPool(options)
  return {
    connect: (connectionName, messagePort, onTerminate) =>
      pool.connect({ connectionName, messagePort, onTerminate }),
    terminate: () => pool.terminate(),
  }
}

class ConnectPool {
  readonly #options: WorkerConnectPoolOptions
  readonly #workers = new Set<PoolWorker>()
  // The connections that wait for a worker, in the order in which they have come
  readonly #queue = new Set<PoolConnection>()

  constructor(options: WorkerConnectPoolOptions) {
    this.#options = options
  }

  connect(connection: PoolConnection): WorkerConnection {
    this.#queue.add(connection)
    this.#connectNext()
    return {
      release: () => {
        const poolWorker = this.#findWorker(connection)
        if (poolWorker) {
          poolWorker.connection = null
          this.#connectNext()
        } else {
          this.#endQueued(connection)
        }
      },
      abort: () => {
        const poolWorker = this.#findWorker(connection)
        if (poolWorker) {
          this.#endWorker(poolWorker)
        } else {
          this.#endQueued(connection)
        }
      },
    }
  }

  async terminate(): Promise<void> {
    for (const connection of this.#queue) {
      this.#endQueued(connection)
    }
    const poolWorkers = [...this.#workers]
    this.#workers.clear()
    await Promise.all(poolWorkers.map(o => terminateWorker(o)))
  }

  /** Gives the first connection of the queue a free worker, or a new one if the pool can have more */
  #connectNext(): void {
    const connection = this.#queue.values().next().value
    if (connection == null) {
      return
    }
    const poolWorker =
      this.#findWorker(null) ??
      (this.#workers.size < this.#options.maxCount
        ? this.#createWorker()
        : null)
    if (poolWorker == null) {
      return
    }
    this.#queue.delete(connection)
    poolWorker.connection = connection
    void sendConnectRequest(poolWorker.worker, connection)
  }

  /** Finds the worker that serves the connection, or a free worker for null */
  #findWorker(connection: PoolConnection | null): PoolWorker | null {
    for (const poolWorker of this.#workers) {
      if (poolWorker.connection === connection) {
        return poolWorker
      }
    }
    return null
  }

  #createWorker(): PoolWorker {
    const indexes = new Set(Array.from(this.#workers, o => o.index))
    let index = 0
    while (indexes.has(index)) {
      index++
    }

    const poolWorker: PoolWorker = {
      index,
      // eslint-disable-next-line sonarjs/prefer-promise-shorthand -- Promise.resolve would not catch an error that createWorker throws. Here the promise rejects with it, and the connection of this worker gets it. Otherwise it would reach the code that has made room for this worker, for example by the release of another connection
      worker: new Promise(resolve => {
        resolve(this.#options.createWorker(index))
      }),
      connection: null,
    }
    this.#workers.add(poolWorker)
    poolWorker.worker.then(
      worker => {
        worker.on('error', error => {
          this.#endWorker(poolWorker, error)
        })
      },
      (error: unknown) => {
        this.#removeWorker(poolWorker, error)
        this.#connectNext()
      },
    )
    return poolWorker
  }

  /** Ends the worker together with its connection, and gives its place to the next connection */
  #endWorker(poolWorker: PoolWorker, error?: null | WorkerError): void {
    // A worker that the pool has ended already can still report an error
    if (this.#removeWorker(poolWorker, error)) {
      void terminateWorker(poolWorker, error)
      this.#connectNext()
    }
  }

  /**
   * Takes the worker out of the pool. Gives false if the pool has ended it already.
   * If the worker has failed while it serves no connection, nobody else can get the error, so it goes to the console
   */
  #removeWorker(poolWorker: PoolWorker, error: unknown): boolean {
    const isRemoved = this.#workers.delete(poolWorker)
    if (isRemoved && error != null && poolWorker.connection == null) {
      console.error(
        '[createWorkerConnectPool] a worker that serves no connection has failed',
        error,
      )
    }
    return isRemoved
  }

  /** Ends the connection if it waits in the queue. One that is not there has ended already */
  #endQueued(connection: PoolConnection): void {
    if (this.#queue.delete(connection)) {
      // Not at once, because a connector must not call onTerminate inside release and abort
      queueMicrotask(() => {
        connection.onTerminate()
      })
    }
  }
}

/** Opens the connection in the worker as soon as the worker has started */
async function sendConnectRequest(
  workerPromise: Promise<IWorker>,
  { connectionName, messagePort }: PoolConnection,
): Promise<void> {
  let worker: IWorker
  try {
    worker = await workerPromise
  } catch (error) {
    refuseWorkerConnection(
      messagePort,
      new WorkerError(
        WorkerErrorType.fatalError,
        `[createWorkerConnectPool] worker failed to start: ${String(error)}`,
        { cause: error },
      ),
    )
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

/** Ends the worker, and then tells its connection, because the worker can no longer do that */
async function terminateWorker(
  poolWorker: PoolWorker,
  error?: null | WorkerError,
): Promise<void> {
  try {
    // If the worker has failed to start, there is nothing to end, and its connection has got the error already
    const worker = await poolWorker.worker.catch(() => null)
    await worker?.terminate()
  } finally {
    poolWorker.connection?.onTerminate(error)
  }
}
