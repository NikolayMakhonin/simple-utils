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

/** An error of a worker or of the connection to it. An error that a function in the worker throws is none of these */
export class WorkerError extends Error {
  readonly type: WorkerErrorType

  constructor(type: WorkerErrorType, message?: null | string) {
    super(message ?? undefined)
    // see: https://github.com/Microsoft/TypeScript/wiki/Breaking-Changes#extending-built-ins-like-error-array-and-map-may-no-longer-work
    Object.setPrototypeOf(this, WorkerError.prototype)
    this.name = 'WorkerError'
    this.type = type
  }
}
