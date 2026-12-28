import { errorEventToWorkerError } from '../helpers'
import type { IWorker, TransferableAny } from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'

/* eslint-disable @typescript-eslint/no-explicit-any -- The contract IWorker gives the data of messages this type */

/** What a listener of IWorker gets for the event of the browser */
const EVENT_VALUES = {
  error: errorEventToWorkerError,
  message: ({ data }: MessageEvent): unknown => data,
  messageerror: () =>
    new WorkerError(WorkerErrorType.messageError, '[WorkerWeb] message error'),
}

/** For each listener of IWorker, the listener of the browser that calls it */
type EventListeners = Map<(value: any) => void, (event: Event) => void>

/** A Worker of a browser as an IWorker */
export class WorkerWeb implements IWorker {
  readonly #worker: Worker
  readonly #listeners: Record<keyof typeof EVENT_VALUES, EventListeners> = {
    error: new Map(),
    message: new Map(),
    messageerror: new Map(),
  }

  constructor(worker: Worker) {
    this.#worker = worker
  }

  postMessage(message: any, transfer: TransferableAny[]): void {
    this.#worker.postMessage(message, transfer)
  }

  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'message', listener: (value: any) => void): this
  on(event: 'messageerror', listener: (error: Error) => void): this
  on(event: keyof typeof EVENT_VALUES, listener: (value: any) => void): this {
    const listeners = this.#listeners[event]
    if (listeners.has(listener)) {
      return this
    }
    function eventListener(browserEvent: Event): void {
      listener(EVENT_VALUES[event](browserEvent as ErrorEvent & MessageEvent))
    }
    listeners.set(listener, eventListener)
    this.#worker.addEventListener(event, eventListener)
    return this
  }

  off(event: 'error', listener: (err: Error) => void): this
  off(event: 'message', listener: (value: any) => void): this
  off(event: 'messageerror', listener: (error: Error) => void): this
  off(event: keyof typeof EVENT_VALUES, listener: (value: any) => void): this {
    const listeners = this.#listeners[event]
    const eventListener = listeners.get(listener)
    if (eventListener) {
      listeners.delete(listener)
      this.#worker.removeEventListener(event, eventListener)
    }
    return this
  }

  terminate(): Promise<void> {
    this.#worker.terminate()
    return Promise.resolve()
  }
}
