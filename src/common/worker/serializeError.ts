import { AbortError } from '@flemist/abort-controller-fast'
import { TimeoutError } from 'src/common/async/timeout/TimeoutError'
import { setOwnProperty } from 'src/common/object/setOwnProperty'
import type { EnumOf } from 'src/common/types/common'
import { WorkerError, type WorkerErrorType } from './WorkerError'

/** The class that deserializeError gives to an error */
export type ErrorSerializedType = EnumOf<typeof ErrorSerializedType>
export const ErrorSerializedType = {
  abort: 'abort',
  timeout: 'timeout',
  worker: 'worker',
  aggregate: 'aggregate',
  /** Any other error, or a thrown value that is no error */
  generic: 'generic',
} as const

/** An error in a form that a structured clone and JSON can take */
export type ErrorSerialized = {
  type: ErrorSerializedType
  /** The error itself, or null if a structured clone cannot take it. A thrown value that is no error also stands here */
  error: unknown
  /** The name, the message, the stack, and the own properties of the error. A thrown value that is no error has none */
  props?: null | Record<string, unknown>
  /** The cause of the error, in the same form as the error */
  cause?: null | ErrorSerialized
  /** The errors of an AggregateError, in the same form as the error */
  errors?: null | ErrorSerialized[]
}

/**
 * Converts an error into data for postMessage or for JSON. From this data, deserializeError creates the error again. The
 * structured clone of postMessage alone would lose the class of an AbortError, a TimeoutError, a WorkerError, and an
 * AggregateError, and the own properties of every error, such as a code. JSON would lose even the message.
 * Also takes a thrown value that is no error. What a structured clone cannot take, such as a function, is left out of the
 * properties, and as a thrown value, it becomes its text
 */
export function serializeError(error: unknown): ErrorSerialized {
  return serializeWithParents(error, [])
}

/** @param parents The errors that hold this one as their cause or in their errors, directly or through other errors */
function serializeWithParents(
  error: unknown,
  parents: readonly unknown[],
): ErrorSerialized {
  const type = getErrorSerializedType(error)
  if (!(error instanceof Error)) {
    return { type, error: canBeCloned(error) ? error : String(error) }
  }

  const props: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(error)) {
    if (key !== 'cause' && canBeCloned(value)) {
      setOwnProperty(props, key, value)
    }
  }
  props.name = error.name
  props.message = error.message
  props.stack = error.stack

  // The cause and the errors of an AggregateError take the same form, because they would lose the same things. One that
  // is also a parent is left out, because it would have no end
  const parentsInside = [...parents, error]
  const { cause } = error
  return {
    type,
    // The clone of an error also contains its cause, which can be a function
    error: canBeCloned(error) ? error : null,
    props,
    cause:
      cause == null || parentsInside.includes(cause)
        ? undefined
        : serializeWithParents(cause, parentsInside),
    errors:
      error instanceof AggregateError
        ? error.errors
            .filter(o => !parentsInside.includes(o))
            .map(o => serializeWithParents(o, parentsInside))
        : undefined,
  }
}

function getErrorSerializedType(error: unknown): ErrorSerializedType {
  if (error instanceof WorkerError) {
    return ErrorSerializedType.worker
  }
  if (error instanceof AbortError) {
    return ErrorSerializedType.abort
  }
  if (error instanceof TimeoutError) {
    return ErrorSerializedType.timeout
  }
  if (error instanceof AggregateError) {
    return ErrorSerializedType.aggregate
  }
  return ErrorSerializedType.generic
}

/** Tells whether postMessage can send the value */
function canBeCloned(value: unknown): boolean {
  try {
    structuredClone(value)
    return true
  } catch {
    return false
  }
}

/** Creates the error or the other thrown value again from the data of serializeError */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- An error can be any value, as the reason of PromiseRejectedResult, and code reads its message without a cast
export function deserializeError(data: ErrorSerialized): any {
  const { props, cause } = data
  if (props == null) {
    return data.error
  }
  const error = createError(data, props) as Error & Record<string, unknown>
  for (const [key, value] of Object.entries(props)) {
    // The name and the message of a DOMException are right already, and they refuse an assignment
    if (error[key] !== value) {
      setOwnProperty(error, key, value)
    }
  }
  if (cause != null) {
    error.cause = deserializeError(cause)
  }
  return error
}

/** Creates an error of the right class with its message. The other properties can still be missing */
function createError(
  { type, error, errors }: ErrorSerialized,
  props: Record<string, unknown>,
): Error {
  const message = props.message as string
  switch (type) {
    case ErrorSerializedType.abort:
      return new AbortError(message, props.reason)
    case ErrorSerializedType.timeout:
      return new TimeoutError(message)
    case ErrorSerializedType.worker:
      return new WorkerError(props.type as WorkerErrorType, message)
    case ErrorSerializedType.aggregate:
      return new AggregateError(
        Array.from(errors ?? [], o => deserializeError(o) as unknown),
        message,
      )
    default:
      // The error itself is no Error after JSON. The same is true if a worker thread of Node.js has ended with it, because
      // the creating thread then gets an object that a structured clone turns into a plain one without a message
      return error instanceof Error ? error : new Error(message)
  }
}
