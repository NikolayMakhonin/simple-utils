import { getStackTrace } from './getStackTrace'

// TODO: write doc comments
export function fixStackTrace<This, Args extends any[], Return>(
  func: (this: This, ...args: Args) => Return,
): (this: This, ...args: Args) => Return {
  return function (this: This, ...args: Args): Return {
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
        ? errorWithStack.stack + '\n' + stack
        : stack
      throw errorWithStack
    }
  }
}
