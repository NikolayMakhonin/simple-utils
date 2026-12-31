import type { Unsubscribe } from 'src/common/types/common'
import type { TransferableAny } from '../types'
import type { IWorker, IWorkerEventMap } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any -- The contract IWorker gives the data of messages this type */

/** The listeners of one event, each with the function that ends its subscription */
type Subscriptions = Map<(value: any) => void, Unsubscribe>

/**
 * The listeners of an IWorker. A listener that is added twice is called once, and one call of `off` removes it, as in a
 * Worker of a browser
 */
export abstract class WorkerBase implements IWorker {
  readonly #subscriptions: Record<keyof IWorkerEventMap, Subscriptions> = {
    error: new Map(),
    message: new Map(),
    messageerror: new Map(),
  }

  on<Type extends keyof IWorkerEventMap>(
    event: Type,
    listener: (value: IWorkerEventMap[Type]) => void,
  ): this {
    const subscriptions = this.#subscriptions[event]
    if (!subscriptions.has(listener)) {
      subscriptions.set(listener, this.subscribe(event, listener))
    }
    return this
  }

  off<Type extends keyof IWorkerEventMap>(
    event: Type,
    listener: (value: IWorkerEventMap[Type]) => void,
  ): this {
    const subscriptions = this.#subscriptions[event]
    subscriptions.get(listener)?.()
    subscriptions.delete(listener)
    return this
  }

  abstract postMessage(message: any, transfer: TransferableAny[]): void

  abstract terminate(): Promise<void>

  /** Calls the listener at each event of the worker, with the value that IWorker gives for it */
  protected abstract subscribe(
    event: keyof IWorkerEventMap,
    listener: (value: any) => void,
  ): Unsubscribe
}
