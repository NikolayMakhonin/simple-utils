import type { Converter } from './types'
import {
  deserializeError,
  type ErrorSerialized,
  serializeError,
} from 'src/common/worker/serializeError'
import { converterStringToBuffer } from './converterStringToBuffer'

const INDENT_SIZE = 2

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return -- Code can throw any value, and
   a caller can read the message of an error without a cast */

/**
 * Converts an error into the UTF-8 bytes of JSON, and these bytes back into an error. The error comes back with the same
 * name, message, stack, and cause, and with its other own enumerable properties as JSON keeps them. An AbortError, a
 * TimeoutError, a WorkerError, and an AggregateError with its errors keep their class. An error of any other class
 * comes back as a plain Error.
 * The converter also takes a thrown value that is no error. The function `to` throws for a bigint and for an object that
 * refers to itself, also inside of a property, because JSON cannot hold them
 */
export const converterErrorToBuffer: Converter<any, Uint8Array> = {
  // Without converterJsonBuffer, because it throws for a property that JSON changes, such as a Date. An error should be
  // converted also if such a property comes back in another form
  to: thrown => {
    const data = leaveOutErrors(serializeError(thrown))
    return converterStringToBuffer.to(JSON.stringify(data, null, INDENT_SIZE))
  },
  from: bytes => {
    const json = converterStringToBuffer.from(bytes)
    return deserializeError(JSON.parse(json) as ErrorSerialized)
  },
}

/**
 * Leaves out the error object itself, also those of its cause and of the errors inside, because JSON would write their
 * properties a second time. A thrown value that is no error stays, because it has no props
 */
function leaveOutErrors(data: ErrorSerialized): ErrorSerialized {
  if (data.props == null) {
    return data
  }
  return {
    ...data,
    error: undefined,
    cause: data.cause == null ? undefined : leaveOutErrors(data.cause),
    errors: data.errors?.map(o => leaveOutErrors(o)),
  }
}
