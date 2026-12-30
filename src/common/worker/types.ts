import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { TransferListItem as TransferableNode } from 'worker_threads'
import type { ISubject } from 'src/common/rx'
import type { EnumOf } from 'src/common/types/common'
import type { ErrorSerialized } from './serializeError'

/* eslint-disable @typescript-eslint/no-explicit-any -- Data that comes from another thread can have any type, as the data
   of a MessageEvent. With unknown, a listener that names the type of its data would not fit. An error can be any value
   too, as the reason of PromiseRejectedResult */

/** An object that postMessage can move to another thread, in a browser or in Node.js */
export type TransferableAny = Transferable | TransferableNode

export type WorkerData<Data> = {
  readonly data: Data
  /**
   * The transfer list of postMessage for the data. The receiving thread gets these objects without a copy, and the
   * sending thread can no longer use them
   */
  readonly transferList?: null | readonly TransferableAny[]
}

// region IWorker

/** A Worker of a browser and a Worker of Node.js in one form */
export interface IWorker {
  postMessage(message: any, transfer: TransferableAny[]): void

  /**
   * An `error` tells that something in the worker has failed and nothing has caught it, that its script could not be
   * loaded, or in Node.js also that the worker has ended by itself. An end by terminate() is no error.
   * A `messageerror` tells that a message could not be read
   */
  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'message', listener: (value: any) => void): this
  on(event: 'messageerror', listener: (error: Error) => void): this

  off(event: 'error', listener: (err: Error) => void): this
  off(event: 'message', listener: (value: any) => void): this
  off(event: 'messageerror', listener: (error: Error) => void): this

  /** Ends the worker at once, also in the middle of its work */
  terminate(): Promise<void>
}

// endregion

// region IMessagePort

export interface IMessagePortEventMap {
  message: MessageEvent
  messageerror: MessageEvent
  /** One of the two sides has closed its port, or the thread of the other side has ended. Only Node.js has this event */
  close: Event
}

/**
 * A MessagePort of a browser and a MessagePort of Node.js in one form. For these methods, both work in the same way, but
 * the types of TypeScript for them do not fit each other. So cast a port of either kind by `as IMessagePort`.
 * They differ in the objects that they can move to another thread: only Node.js can move a Blob, a FileHandle, and an
 * X509Certificate. In a browser, a listener of `close` is never called
 */
export interface IMessagePort {
  addEventListener<Type extends keyof IMessagePortEventMap>(
    type: Type,
    listener: (event: IMessagePortEventMap[Type]) => void,
  ): void

  removeEventListener<Type extends keyof IMessagePortEventMap>(
    type: Type,
    listener: (event: IMessagePortEventMap[Type]) => void,
  ): void

  postMessage(
    value: any,
    transferList?: null | readonly TransferableAny[],
  ): void

  start(): void

  close(): void
}

// endregion

// region WorkerClient

export type WorkerClientStatus = EnumOf<typeof WorkerClientStatus>
export const WorkerClientStatus = {
  /** Before connect() */
  disconnected: 'disconnected',
  connecting: 'connecting',
  connected: 'connected',
  /** After close(), as long as the worker has not confirmed it */
  closing: 'closing',
  /** The end. A client connects only once */
  closed: 'closed',
} as const

export type WorkerClientRequestType = EnumOf<typeof WorkerClientRequestType>
export const WorkerClientRequestType = {
  data: 'data',
  close: 'close',
} as const

export type WorkerClientRequestData<Data> = {
  type: typeof WorkerClientRequestType.data
  data: WorkerData<Data>
}
export type WorkerClientRequestClose = {
  type: typeof WorkerClientRequestType.close
}
/** What a client sends to the worker */
export type WorkerClientRequest<Data> =
  WorkerClientRequestData<Data> | WorkerClientRequestClose

export type WorkerClientResponseType = EnumOf<typeof WorkerClientResponseType>
export const WorkerClientResponseType = {
  status: 'status',
  data: 'data',
  error: 'error',
} as const

export type WorkerClientResponseStatus = {
  type: typeof WorkerClientResponseType.status
  status: WorkerClientStatus
}
export type WorkerClientResponseData<Data> = {
  type: typeof WorkerClientResponseType.data
  data: WorkerData<Data>
}
export type WorkerClientResponseError = {
  type: typeof WorkerClientResponseType.error
  error: any
}
/** What a client gives to its listeners: the data and the errors of the worker, and each new status of the client */
export type WorkerClientResponse<Data> =
  | WorkerClientResponseStatus
  | WorkerClientResponseData<Data>
  | WorkerClientResponseError

// endregion

// region WorkerServer

export type WorkerServerRequestType = EnumOf<typeof WorkerServerRequestType>
export const WorkerServerRequestType = {
  data: 'data',
  error: 'error',
  close: 'close',
} as const

export type WorkerServerRequestData<Data> = {
  type: typeof WorkerServerRequestType.data
  data: WorkerData<Data>
}
export type WorkerServerRequestError = {
  type: typeof WorkerServerRequestType.error
  error: any
}
export type WorkerServerRequestClose = {
  type: typeof WorkerServerRequestType.close
}
/**
 * What a server gives to its listeners: the data of the client, its wish to close the connection, and an error of the
 * worker that nothing has caught, whatever code of the worker it comes from
 */
export type WorkerServerRequest<Data> =
  | WorkerServerRequestData<Data>
  | WorkerServerRequestError
  | WorkerServerRequestClose

export type WorkerServerResponseType = EnumOf<typeof WorkerServerResponseType>
export const WorkerServerResponseType = {
  connected: 'connected',
  data: 'data',
  error: 'error',
  close: 'close',
} as const

export type WorkerServerResponseConnected = {
  type: typeof WorkerServerResponseType.connected
}
export type WorkerServerResponseData<Data> = {
  type: typeof WorkerServerResponseType.data
  data: WorkerData<Data>
}
export type WorkerServerResponseError = {
  type: typeof WorkerServerResponseType.error
  error: ErrorSerialized
}
export type WorkerServerResponseClose = {
  type: typeof WorkerServerResponseType.close
}
/** What a server sends to its client */
export type WorkerServerResponse<Data> =
  | WorkerServerResponseConnected
  | WorkerServerResponseData<Data>
  | WorkerServerResponseError
  | WorkerServerResponseClose

// endregion

// region WorkerConnect

/**
 * Opens a connection to a worker through the port. The function that does this is called a connector.
 * If the connector ends the worker of a connection, or drops a connection that has no worker yet, it calls onTerminate,
 * because no worker can close the connection then. If an error of the worker is the reason, it passes this error, so
 * that the operation of the connection ends with it.
 * It must not call onTerminate inside connect, abort, or release, because the caller can call them while it handles an
 * event of the connection, and onTerminate leads to such an event
 */
export type WorkerConnect = (
  connectionName: string,
  messagePort: IMessagePort,
  onTerminate: (error?: unknown) => void,
) => WorkerConnection

/** An open connection from the view of the connector */
export type WorkerConnection = {
  /** Tells once that the connection no longer needs the worker, so that the connector can use it again or end it */
  release(): void
  /**
   * Tells before the release that the worker must serve no other connection, because it can still run the operation of
   * this one, which was cancelled or has ended in another way, or because it has failed. So the connector can end the
   * worker at once. A repeated call changes nothing
   */
  abort(): void
}

/** The message by which a connector asks the thread of the worker for a connection */
export type WorkerConnectRequest = {
  type: 'connect'
  connectionName: string
  messagePort: IMessagePort
  /** How far the connecting thread corrects the clock of the device, so that the worker gives the same dates */
  clockDateRealOffset: number | null
  /** The earliest real date that the connecting thread holds for possible, so that the worker gives no earlier one */
  clockDateRealDateMinimum: number | null
}

/** Serves the connections of one name in the worker. It gets the port of each new connection */
export type WorkerServerHandler = (messagePort: IMessagePort) => void

// endregion

// region WorkerEvent

/** A question to the other side of a call, which answers it by a response or by an error with the same requestId */
export type WorkerEventRequest<Data> = {
  type: 'request'
  requestId: number
  data: WorkerData<Data>
}

export type WorkerEventResponse<Data> = {
  type: 'response'
  requestId: number
  data: WorkerData<Data>
}

export type WorkerEventResponseError = {
  type: 'responseError'
  requestId: number
  error: ErrorSerialized
}

/** A message to the other side of a call that needs no answer */
export type WorkerEventFire<Data> = {
  type: 'event'
  data: WorkerData<Data>
}

/** What the two sides of a running call can send each other besides the input and the output, in both directions */
export type WorkerEvent<Data> =
  | WorkerEventRequest<Data>
  | WorkerEventResponse<Data>
  | WorkerEventResponseError
  | WorkerEventFire<Data>

/** One side of a running call: emits events to the other side, and gives the events of the other side to its listeners */
export interface IWorkerEventBus<
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> extends ISubject<EventOutput, EventInput> {
  /** Aborts when the call ends, whatever the reason is */
  readonly abortSignal: IAbortSignalFast
}

// endregion
