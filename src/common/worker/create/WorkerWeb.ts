import type { ConsoleMethods } from 'src/common/debug/console/consoleReplace'
import type { Unsubscribe } from 'src/common/types/common'
import { errorEventToWorkerError } from '../helpers'
import type { TransferableAny } from '../types'
import type { WorkerConsoleMessage } from '../workerConsoleToPage'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import type { IWorkerEventMap } from './types'
import { WorkerBase } from './WorkerBase'

/* eslint-disable @typescript-eslint/no-explicit-any -- The contract IWorker gives the data of messages this type */

/** What a listener of IWorker gets for the event of the browser */
const EVENT_VALUES = {
  error: errorEventToWorkerError,
  message: ({ data }: MessageEvent): unknown => data,
  messageerror: () =>
    new WorkerError(WorkerErrorType.messageError, '[WorkerWeb] message error'),
}

/**
 * A Worker of a browser as an IWorker. If the worker sends the calls of its console by workerConsoleToPage, this object
 * makes each of them on the console of its own thread, and no listener of `message` gets the message of such a call
 */
export class WorkerWeb extends WorkerBase {
  readonly #worker: Worker

  constructor(worker: Worker) {
    super()
    this.#worker = worker
    // The worker calls its listeners in the order in which they were added, so this one gets each message before the
    // listeners that the method `on` adds
    worker.addEventListener('message', callConsoleForWorker)
  }

  postMessage(message: any, transfer: TransferableAny[]): void {
    this.#worker.postMessage(message, transfer)
  }

  terminate(): Promise<void> {
    this.#worker.terminate()
    return Promise.resolve()
  }

  protected subscribe(
    event: keyof IWorkerEventMap,
    listener: (value: any) => void,
  ): Unsubscribe {
    const worker = this.#worker
    function eventListener(browserEvent: Event): void {
      listener(EVENT_VALUES[event](browserEvent as ErrorEvent & MessageEvent))
    }
    worker.addEventListener(event, eventListener)
    return () => {
      worker.removeEventListener(event, eventListener)
    }
  }
}

/**
 * Makes the call of the console that the worker has sent by workerConsoleToPage, on the console of this thread. It stops
 * the event, so that no listener of IWorker gets this message
 */
function callConsoleForWorker(
  event: MessageEvent<null | undefined | WorkerConsoleMessage>,
): void {
  const { data } = event
  // Other code of the worker can send messages of its own, such as null
  if (data?.type !== 'console') {
    return
  }
  event.stopImmediatePropagation()
  const consoleMethods: ConsoleMethods = console
  consoleMethods[data.level](...data.args)
}
