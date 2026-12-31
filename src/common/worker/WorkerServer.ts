import { type ISubject, type Listener, Subject } from 'src/common/rx'
import type { EnumOf, Unsubscribe } from 'src/common/types/common'
import { getWorkerFatalErrors } from './helpers'
import { serializeError } from './serializeError'
import {
  type IMessagePort,
  type WorkerServerRequest,
  WorkerServerRequestType,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'

export type WorkerServerOptions = {
  messagePort: IMessagePort
}

export class WorkerServer<RequestData, ResponseData> implements IWorkerServer<
  RequestData,
  ResponseData
> {
  readonly #messagePort: IMessagePort
  readonly #events = new Subject<WorkerServerRequest<RequestData>>()
  #status: WorkerServerStatus = WorkerServerStatus.disconnected
  #unsubscribeWorkerFatalErrors: Unsubscribe | null = null

  constructor({ messagePort }: WorkerServerOptions) {
    this.#messagePort = messagePort
  }

  get status(): WorkerServerStatus {
    return this.#status
  }

  subscribe(listener: Listener<WorkerServerRequest<RequestData>>): Unsubscribe {
    if (this.#status === WorkerServerStatus.closed) {
      throw new WorkerError(
        WorkerErrorType.closed,
        '[WorkerServer] cannot subscribe after close',
      )
    }
    return this.#events.subscribe(listener)
  }

  emit(event: WorkerServerResponse<ResponseData>): void {
    if (this.#status === WorkerServerStatus.closed) {
      return
    }
    if (this.#status !== WorkerServerStatus.connected) {
      throw new WorkerError(
        WorkerErrorType.closed,
        `[WorkerServer] cannot emit when status is ${this.#status}`,
      )
    }
    this.#messagePort.postMessage(
      event,
      event.type === WorkerServerResponseType.data
        ? event.data.transferList
        : null,
    )
  }

  close(): void {
    this.#unsubscribeWorkerFatalErrors?.()
    this.#status = WorkerServerStatus.closed
    this.#messagePort.postMessage({ type: WorkerServerResponseType.close })
    this.#messagePort.close()
  }

  connect(): void {
    if (this.#status !== WorkerServerStatus.disconnected) {
      throw new Error(
        `[WorkerServer] cannot connect when status is ${this.#status}`,
      )
    }

    this.#status = WorkerServerStatus.connected
    this.#unsubscribeWorkerFatalErrors = getWorkerFatalErrors().subscribe(
      error => {
        this.#emitError(error)
        void this.#events.emit({ type: WorkerServerRequestType.error, error })
      },
    )

    const messagePort = this.#messagePort
    messagePort.addEventListener('message', ({ data }) => {
      void this.#events.emit(data as WorkerServerRequest<RequestData>)
    })
    messagePort.addEventListener('messageerror', () => {
      this.#emitError(
        new WorkerError(
          WorkerErrorType.messageError,
          '[WorkerServer] message error',
        ),
      )
    })
    // Only Node.js has this event. It also comes when the thread of the client has ended without a message
    messagePort.addEventListener('close', () => {
      void this.#events.emit({ type: WorkerServerRequestType.close })
    })
    messagePort.start()

    this.emit({ type: WorkerServerResponseType.connected })
  }

  #emitError(error: WorkerError): void {
    this.emit({
      type: WorkerServerResponseType.error,
      error: serializeError(error),
    })
  }
}

export type WorkerServerStatus = EnumOf<typeof WorkerServerStatus>
export const WorkerServerStatus = {
  /** Before connect() */
  disconnected: 'disconnected',
  connected: 'connected',
  /** After close(). A server connects only once */
  closed: 'closed',
} as const

/**
 * One connection from the side of the worker. Emits messages to the client, and gives its listeners what the client sends.
 * An error of the thread that nothing has caught goes to both, the client and the listeners.
 * Like the method send of a WebSocket, `emit` throws before connect(), and drops a message without an error after close()
 */
export interface IWorkerServer<RequestData, ResponseData> extends ISubject<
  WorkerServerRequest<RequestData>,
  WorkerServerResponse<ResponseData>
> {
  readonly status: WorkerServerStatus

  /** Opens the connection. The client waits for this */
  connect(): void

  /**
   * Closes the connection and tells the client. It can also refuse a client, without a call of connect() before.
   * In Node.js, the listeners can still get messages after it, which the client has sent before
   */
  close(): void
}
