/**
 * Throws the errors that code has collected from several operations, which it ran to the end although some of them
 * failed: one error as it is, and several errors as one AggregateError with this message. The list must hold at least one
 * error, because the function always throws
 */
export function throwErrors(
  errors: readonly unknown[],
  message: string,
): never {
  throw errors.length === 1 ? errors[0] : new AggregateError(errors, message)
}
