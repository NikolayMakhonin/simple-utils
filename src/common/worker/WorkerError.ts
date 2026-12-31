import type { EnumOf } from 'src/common/types/common'

export type WorkerErrorType = EnumOf<typeof WorkerErrorType>
export const WorkerErrorType = {
  /** A message could not be read, or it was none of those that the receiver knows */
  messageError: 'messageError',
  /** Something has failed in the worker, and nothing has caught it. The worker cannot go on, so it will be ended */
  fatalError: 'fatalError',
  /** The connection is not open, for example because the worker has ended */
  closed: 'closed',
} as const

/**
 * Tells that a worker has failed or could not start, or that the connection to it has failed or is closed. An error that
 * a function in the worker throws reaches its caller as it is. So the class tells a failed worker from a failed function.
 * The cause holds the error behind this one, such as an error that nothing in the worker has caught. In a browser it can
 * be missing, because the page may get only the text of that error
 */
export class WorkerError extends Error {
  readonly type: WorkerErrorType

  constructor(
    type: WorkerErrorType,
    message?: null | string,
    options?: null | ErrorOptions,
  ) {
    super(message ?? undefined, options ?? undefined)
    // see: https://github.com/Microsoft/TypeScript/wiki/Breaking-Changes#extending-built-ins-like-error-array-and-map-may-no-longer-work
    Object.setPrototypeOf(this, WorkerError.prototype)
    this.name = 'WorkerError'
    this.type = type
  }
}
