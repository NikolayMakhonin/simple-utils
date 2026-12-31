import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { EMPTY_FUNC } from 'src/common/constants'
import {
  type ISubject,
  type Listener,
  Subject,
  waitObservable,
} from 'src/common/rx'
import type { Unsubscribe } from 'src/common/types/common'
import { deserializeError } from './serializeError'
import {
  type IMessagePort,
  type WorkerClientRequest,
  WorkerClientRequestType,
  type WorkerClientResponse,
  WorkerClientResponseType,
  WorkerClientStatus,
  type WorkerConnect,
  type WorkerConnection,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'

/**
 * One connection to a worker. Behind it stands one object, or one call of a function, that serves this connection alone.
 * So code can use it like an object with asynchronous methods, or like a call of an asynchronous function, in its own
 * thread. The code need not know where the work runs: in which of several workers, or even without a worker.
 * Emits messages to the worker. Its listeners get what the worker sends, the errors, and each new status.
 * Like the method send of a WebSocket, `emit` throws before the connection is open, and drops a message without an error
 * when the connection closes or has closed, because the worker can close it at any moment
 */
export interface IWorkerClient<RequestData, ResponseData> extends ISubject<
  WorkerClientResponse<ResponseData>,
  WorkerClientRequest<RequestData>
> {
  readonly status: WorkerClientStatus

  /**
   * Opens the connection. Rejects if the connection closes before it is open. A client connects only once, so each
   * further call gives the same promise
   */
  connect(): Promise<void>

  /** Closes the connection for ever. Resolves when the worker has closed it too */
  close(): Promise<void>

  /**
   * Closes the connection like close(), but for a worker that can still run the work of this connection. The connector
   * can then end the worker at once, in the middle of this work, so that it serves no other connection beside it
   */
  abort(): Promise<void>
}

export type WorkerClientOptions = {
  /** Tells the worker which of its handlers has to serve the connection */
  connectionName: string
  connect: WorkerConnect
  /** Its abort closes the connection. The connector can then end the worker at once, in the middle of its work */
  abortSignal?: null | IAbortSignalFast
}

export class WorkerClient<RequestData, ResponseData> implements IWorkerClient<
  RequestData,
  ResponseData
> {
  readonly #options: WorkerClientOptions
  readonly #events = new Subject<WorkerClientResponse<ResponseData>>()
  readonly #unsubscribeAbort: Unsubscribe | null
  #status: WorkerClientStatus = WorkerClientStatus.disconnected
  // The port of this side. connect() creates it together with the port of the worker
  #messagePort!: IMessagePort
  // Null before connect() and after the release
  #connection: WorkerConnection | null = null
  #connectPromise: Promise<void> | null = null
  #closePromise: Promise<void> | null = null

  constructor(options: WorkerClientOptions) {
    this.#options = options
    this.#unsubscribeAbort =
      options.abortSignal?.subscribe(() => {
        void this.abort()
      }) ?? null
  }

  get status(): WorkerClientStatus {
    return this.#status
  }

  connect(): Promise<void> {
    this.#connectPromise ??= this.#connect()
    return this.#connectPromise
  }

  async #connect(): Promise<void> {
    if (this.#closePromise != null) {
      throw new WorkerError(
        WorkerErrorType.closed,
        '[WorkerClient] cannot connect after close',
      )
    }
    this.#setStatus(WorkerClientStatus.connecting)
    const statusNextPromise = this.#waitStatusNext()
    // Nothing is awaited before this call. So an abort right after connect() already finds the connection
    this.#openConnection()
    await statusNextPromise
    if (this.#status !== WorkerClientStatus.connected) {
      throw new WorkerError(
        WorkerErrorType.closed,
        `[WorkerClient] connection failed; status: ${this.#status}`,
      )
    }
  }

  #openConnection(): void {
    const { port1, port2 } = new MessageChannel()
    const messagePort: IMessagePort = port2
    this.#messagePort = messagePort
    messagePort.addEventListener('message', ({ data }) => {
      this.#onMessage(data as WorkerServerResponse<ResponseData>)
    })
    messagePort.addEventListener('messageerror', () => {
      this.#emitError(
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerClient] message error',
        ),
      )
    })
    // Only Node.js has this event. A worker tells about the close before it closes its port, and that ends the connection.
    // So if this event ends it, the worker is lost, for example because its thread ran out of memory
    messagePort.addEventListener('close', () => {
      this.#connection?.abort()
      this.#end()
    })
    messagePort.start()

    const { connectionName, connect } = this.#options
    try {
      this.#connection = connect(connectionName, port1, error => {
        this.#end(error)
      })
    } catch (error) {
      const workerError = new WorkerError(
        WorkerErrorType.closed,
        `[WorkerClient] connector failed: ${String(error)}`,
        { cause: error },
      )
      this.#end(workerError)
      throw workerError
    }
  }

  #onMessage(message: WorkerServerResponse<ResponseData>): void {
    switch (message.type) {
      case WorkerServerResponseType.connected:
        this.#setStatus(WorkerClientStatus.connected)
        break
      case WorkerServerResponseType.data:
        void this.#events.emit({
          type: WorkerClientResponseType.data,
          data: message.data,
        })
        break
      case WorkerServerResponseType.error: {
        const error: unknown = deserializeError(message.error)
        // The connector has to learn first that the worker is lost. A listener can close the connection at the error, and
        // the connector could give the released worker to another connection
        if (
          error instanceof WorkerError &&
          error.type === WorkerErrorType.fatalError
        ) {
          this.#connection?.abort()
        }
        this.#emitError(error)
        break
      }
      case WorkerServerResponseType.close:
        this.#end()
        break
      default:
        this.#emitError(
          new WorkerError(
            WorkerErrorType.messageError,
            `[WorkerClient] unexpected message: ${JSON.stringify(message)}`,
          ),
        )
    }
  }

  /**
   * Ends the connection once. The worker, its port, and the connector can each tell about the end, and the worker cannot
   * do it if the connector has ended it
   */
  #end(error?: null | WorkerError): void {
    if (this.#status === WorkerClientStatus.closed) {
      return
    }
    if (error != null) {
      // Comes before the status, because a listener can stop listening when the connection has closed
      this.#emitError(error)
    }
    this.#messagePort.close()
    // Comes before the status, because a listener can open the next connection then, which has to find the worker free
    this.#release()
    this.#setStatus(WorkerClientStatus.closed)
  }

  #emitError(error: unknown): void {
    void this.#events.emit({ type: WorkerClientResponseType.error, error })
  }

  #setStatus(status: WorkerClientStatus): void {
    this.#status = status
    void this.#events.emit({ type: WorkerClientResponseType.status, status })
  }

  #waitStatusNext(): Promise<unknown> {
    return waitObservable(
      this.#events,
      event => event.type === WorkerClientResponseType.status,
    )
  }

  close(): Promise<void> {
    // The worker confirms the close in a later message. But the caller can open its next connection before that, for
    // example after the result of a call, and this one has to find the worker free
    this.#release()
    return this.#closeConnection()
  }

  abort(): Promise<void> {
    // The worker can still run the work of this connection. So it is not released at once as by close(), but only when the
    // connection has closed, and the connector learns that it can end the worker
    this.#connection?.abort()
    return this.#closeConnection()
  }

  /** Unlike close(), it leaves the release of the worker to the end of the connection */
  #closeConnection(): Promise<void> {
    this.#closePromise ??= this.#close()
    return this.#closePromise
  }

  async #close(): Promise<void> {
    // Only the end counts here. The error of a failed connection goes to the caller of connect()
    await this.#connectPromise?.catch(EMPTY_FUNC)
    if (this.#status === WorkerClientStatus.disconnected) {
      // The method abort() leaves the release to the end of the connection, and this client has none. So its subscription
      // to the abort signal ends here
      this.#release()
      this.#setStatus(WorkerClientStatus.closed)
    } else if (this.#status === WorkerClientStatus.connected) {
      this.#setStatus(WorkerClientStatus.closing)
      const statusNextPromise = this.#waitStatusNext()
      this.#messagePort.postMessage({ type: WorkerClientRequestType.close })
      await statusNextPromise
    }
  }

  /** Tells the connector once that the connection no longer needs the worker. An abort has nothing to end after that */
  #release(): void {
    this.#unsubscribeAbort?.()
    this.#connection?.release()
    this.#connection = null
  }

  subscribe(
    listener: Listener<WorkerClientResponse<ResponseData>>,
  ): Unsubscribe {
    return this.#events.subscribe(listener)
  }

  emit(event: WorkerClientRequest<RequestData>): void {
    if (
      this.#status === WorkerClientStatus.closing ||
      this.#status === WorkerClientStatus.closed
    ) {
      return
    }
    if (this.#status !== WorkerClientStatus.connected) {
      throw new WorkerError(
        WorkerErrorType.closed,
        `[WorkerClient] cannot emit when status is ${this.#status}`,
      )
    }
    this.#messagePort.postMessage(
      event,
      event.type === WorkerClientRequestType.data
        ? event.data.transferList
        : null,
    )
  }
}
