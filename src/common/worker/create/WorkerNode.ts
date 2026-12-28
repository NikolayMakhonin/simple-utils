import type {
  TransferListItem as TransferableNode,
  Worker as NodeWorker,
} from 'worker_threads'
import type { IWorker, TransferableAny } from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'

/* eslint-disable @typescript-eslint/no-explicit-any -- The contract IWorker gives the data of messages this type */

/**
 * A Worker of Node.js as an IWorker. If the thread ends by itself, the listeners of `error` get a WorkerError, of the type
 * `closed` after the exit code 0, and of the type `fatalError` after any other
 */
export class WorkerNode implements IWorker {
  readonly #worker: NodeWorker
  /** For each listener of `error`, the listener of the exit that calls it too */
  readonly #exitListeners = new WeakMap<
    (error: Error) => void,
    (exitCode: number) => void
  >()
  #isTerminated = false

  constructor(worker: NodeWorker) {
    this.#worker = worker
  }

  postMessage(message: any, transfer: TransferableAny[]): void {
    this.#worker.postMessage(message, transfer as TransferableNode[])
  }

  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'message', listener: (value: any) => void): this
  on(event: 'messageerror', listener: (error: Error) => void): this
  on(
    event: 'error' | 'message' | 'messageerror',
    listener: (value: any) => void,
  ): this {
    // An EventEmitter would call a listener twice that is added twice, and a Worker of a browser calls it once
    if (this.#worker.listeners(event).includes(listener)) {
      return this
    }
    this.#worker.on(event, listener)
    if (event === 'error') {
      const exitListener = this.#createExitListener(listener)
      this.#exitListeners.set(listener, exitListener)
      this.#worker.on('exit', exitListener)
    }
    return this
  }

  off(event: 'error', listener: (err: Error) => void): this
  off(event: 'message', listener: (value: any) => void): this
  off(event: 'messageerror', listener: (error: Error) => void): this
  off(
    event: 'error' | 'message' | 'messageerror',
    listener: (value: any) => void,
  ): this {
    this.#worker.off(event, listener)
    const exitListener = this.#exitListeners.get(listener)
    if (event === 'error' && exitListener) {
      this.#worker.off('exit', exitListener)
    }
    return this
  }

  async terminate(): Promise<void> {
    this.#isTerminated = true
    await this.#worker.terminate()
  }

  #createExitListener(
    listener: (error: Error) => void,
  ): (exitCode: number) => void {
    return exitCode => {
      // The method terminate gives the thread the exit code 1, the same as an uncaught error. But it is no failure
      if (!this.#isTerminated) {
        const type =
          exitCode === 0 ? WorkerErrorType.closed : WorkerErrorType.fatalError
        listener(
          new WorkerError(
            type,
            `[WorkerNode] worker exited with code ${exitCode}`,
          ),
        )
      }
    }
  }
}
