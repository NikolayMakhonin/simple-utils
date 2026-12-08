import { getStackTrace } from './getStackTrace'

/**
 * Like func, but an error that func throws gets the stack of the call appended to its own stack, so that it shows
 * where the call came from also when the error was created elsewhere; a thrown value that is not an Error comes out as
 * an Error whose cause is that value. A rejection of a promise that func returns gets nothing, and every call captures
 * the stack in advance
 */
export function fixStackTrace<This, Args extends unknown[], Return>(
  func: (this: This, ...args: Args) => Return,
): (this: This, ...args: Args) => Return {
  return function callWithStackTrace(this: This, ...args: Args): Return {
    const stack = getStackTrace()
    try {
      return func.apply(this, args)
    } catch (error) {
      // A thrown value other than an error has no stack to extend
      const errorWithStack =
        error instanceof Error
          ? error
          : new Error(String(error), { cause: error })
      errorWithStack.stack = errorWithStack.stack
        ? `${errorWithStack.stack}\n${stack}`
        : stack
      throw errorWithStack
    }
  }
}
