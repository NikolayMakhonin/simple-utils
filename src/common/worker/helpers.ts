import { type IObservable, type ISubject, Subject } from 'src/common/rx'
import type { Unsubscribe } from 'src/common/types/common'
import { serializeError } from './serializeError'
import { type IMessagePort, WorkerServerResponseType } from './types'
import { WorkerError, WorkerErrorType } from './WorkerError'

/** Tells whether the code runs in a web worker of any kind. It gives false in a page and outside of browsers */
export function isWebWorker(): boolean {
  return (
    typeof WorkerGlobalScope !== 'undefined' &&
    self instanceof WorkerGlobalScope
  )
}

/** Ends a connection that no server will serve. The client gets the error and then the close, as it does from a server */
export function refuseWorkerConnection(
  messagePort: IMessagePort,
  error: unknown,
): void {
  messagePort.postMessage({
    type: WorkerServerResponseType.error,
    error: serializeError(error),
  })
  // In a browser, a client does not notice that the other port has closed. Without this message, it would wait forever
  messagePort.postMessage({ type: WorkerServerResponseType.close })
  messagePort.close()
}

let workerFatalErrors: ISubject<WorkerError> | null = null

/**
 * Gives each error of this thread that nothing has caught, also a rejection that nothing handles. In Node.js, it also
 * gives a WorkerError of the type `closed` when the thread is about to end because it has nothing more to do.
 * The errors come only as long as there are listeners. They change nothing for Node.js: a thread still ends after an
 * uncaught error
 */
export function getWorkerFatalErrors(): IObservable<WorkerError> {
  workerFatalErrors ??= new Subject<WorkerError>({
    // Not by isWebWorker(), because a page gets its uncaught errors in the same way as a web worker
    startStopNotifier:
      typeof self === 'undefined' ? listenInNode : listenInBrowser,
  })
  return workerFatalErrors
}

function listenInBrowser(emit: (error: WorkerError) => unknown): Unsubscribe {
  function onError(event: ErrorEvent): void {
    emit(errorEventToWorkerError(event))
  }

  function onUnhandledRejection({ reason }: PromiseRejectionEvent): void {
    if (!isWebWorker()) {
      // Not the stack, because it has no message in Firefox and Safari
      emit(createFatalError(String(reason)))
      return
    }
    // The thread that has created a web worker gets an event for an uncaught error of the worker, but none for a
    // rejection. So the reason is thrown once more, from a timer, where nothing catches it. This also calls onError
    // here, so nothing is emitted twice
    setTimeout(() => {
      throw reason
    })
  }

  self.addEventListener('error', onError)
  self.addEventListener('unhandledrejection', onUnhandledRejection)
  return () => {
    self.removeEventListener('error', onError)
    self.removeEventListener('unhandledrejection', onUnhandledRejection)
  }
}

function listenInNode(emit: (error: WorkerError) => unknown): Unsubscribe {
  function onError(thrown: unknown): void {
    emit(createFatalError(getStackOrText(thrown)))
  }

  function onBeforeExit(): void {
    emit(
      new WorkerError(
        WorkerErrorType.closed,
        '[getWorkerFatalErrors] worker closed',
      ),
    )
  }

  // This event only tells about the error, also about a rejection that nothing handles. Node.js then ends the thread,
  // because nothing can trust it any more. A listener of uncaughtException would keep it running
  process.on('uncaughtExceptionMonitor', onError)
  process.on('beforeExit', onBeforeExit)
  return () => {
    process.off('uncaughtExceptionMonitor', onError)
    process.off('beforeExit', onBeforeExit)
  }
}

function createFatalError(text: string): WorkerError {
  return new WorkerError(
    WorkerErrorType.fatalError,
    `[getWorkerFatalErrors] error: ${text}`,
  )
}

/** Converts the error event of a web worker into an error whose message holds the text, the place, and the stack */
export function errorEventToWorkerError({
  message,
  filename,
  lineno,
  colno,
  error,
}: ErrorEvent): WorkerError {
  let text =
    message ||
    // A worker whose script cannot be loaded fires a plain Event, which has none of these fields
    '[errorEventToWorkerError] error event without a message, such as a worker fires when its script fails to load'
  if (filename) {
    text += `\n${filename}:${lineno}:${colno}`
  }
  if (error != null) {
    text += `\n${getStackOrText(error)}`
  }
  return new WorkerError(WorkerErrorType.fatalError, text)
}

function getStackOrText(thrown: unknown): string {
  return (thrown as null | undefined | Partial<Error>)?.stack ?? String(thrown)
}
