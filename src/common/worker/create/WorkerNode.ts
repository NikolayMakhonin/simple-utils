import type {
  TransferListItem as TransferableNode,
  Worker as NodeWorker,
} from 'worker_threads'
import type { Unsubscribe } from 'src/common/types/common'
import type { TransferableAny } from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import type { IWorkerEventMap } from './types'
import { WorkerBase } from './WorkerBase'

/* eslint-disable @typescript-eslint/no-explicit-any -- The contract IWorker gives the data of messages this type */

/**
 * A Worker of Node.js as an IWorker. For an error that nothing in the thread has caught, the listeners of `error` get a
 * WorkerError of the type `fatalError`, whose cause is this error. If the thread ends by itself without such an error,
 * they get a WorkerError of the type `closed` for the exit code 0, and of the type `fatalError` for any other
 */
export class WorkerNode extends WorkerBase {
  readonly #worker: NodeWorker
  #isTerminated = false

  constructor(worker: NodeWorker) {
    super()
    this.#worker = worker
  }

  postMessage(message: any, transfer: TransferableAny[]): void {
    this.#worker.postMessage(message, transfer as TransferableNode[])
  }

  async terminate(): Promise<void> {
    this.#isTerminated = true
    await this.#worker.terminate()
  }

  protected subscribe(
    event: keyof IWorkerEventMap,
    listener: (value: any) => void,
  ): Unsubscribe {
    if (event === 'error') {
      return this.#subscribeError(listener)
    }
    const worker = this.#worker
    function eventListener(value: unknown): void {
      listener(
        event === 'message'
          ? value
          : new WorkerError(
              WorkerErrorType.messageError,
              `[WorkerNode] message error: ${String(value)}`,
              { cause: value },
            ),
      )
    }
    worker.on(event, eventListener)
    return () => {
      worker.off(event, eventListener)
    }
  }

  #subscribeError(listener: (error: WorkerError) => void): Unsubscribe {
    const worker = this.#worker
    let hasFailed = false
    function onError(error: unknown): void {
      hasFailed = true
      listener(
        new WorkerError(
          WorkerErrorType.fatalError,
          `[WorkerNode] uncaught error in the worker thread: ${String(error)}`,
          { cause: error },
        ),
      )
    }

    const onExit = (exitCode: number): void => {
      // The thread also exits after an uncaught error, which the listener has got already, and by the method terminate,
      // which is no failure
      if (!hasFailed && !this.#isTerminated) {
        listener(
          new WorkerError(
            exitCode === 0
              ? WorkerErrorType.closed
              : WorkerErrorType.fatalError,
            `[WorkerNode] worker exited with code ${exitCode}`,
          ),
        )
      }
    }

    worker.on('error', onError)
    worker.on('exit', onExit)
    return () => {
      worker.off('error', onError)
      worker.off('exit', onExit)
    }
  }
}
