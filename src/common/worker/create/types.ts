import type { TransferableAny } from '../types'
import type { WorkerError } from '../WorkerError'

/* eslint-disable @typescript-eslint/no-explicit-any -- A message can have any type, as the data of a MessageEvent. With
   unknown, a listener that names the type of its message would not fit */

/** What the listeners of an IWorker get for each of its events */
export interface IWorkerEventMap {
  /**
   * Something in the worker has failed and nothing has caught it, its script could not be loaded, or in Node.js also the
   * worker has ended by itself. An end by terminate() is no error
   */
  error: WorkerError
  message: any
  /** A message could not be read */
  messageerror: WorkerError
}

/** A Worker of a browser and a Worker of Node.js in one form */
export interface IWorker {
  postMessage(message: any, transfer: TransferableAny[]): void

  on<Type extends keyof IWorkerEventMap>(
    event: Type,
    listener: (value: IWorkerEventMap[Type]) => void,
  ): this

  off<Type extends keyof IWorkerEventMap>(
    event: Type,
    listener: (value: IWorkerEventMap[Type]) => void,
  ): this

  /** Ends the worker at once, also in the middle of its work */
  terminate(): Promise<void>
}
