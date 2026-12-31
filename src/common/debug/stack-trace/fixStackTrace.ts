import { getStackFrames } from './getStackFrames'

/** The result type of a function of fixStackTrace: that of func, but with a plain Promise for every kind of Promise */
export type FixStackTraceResult<Return> =
  Return extends Promise<infer Value> ? Promise<Value> : Return

/**
 * Returns a function that calls func and adds the stack trace of this call to the Error with which func fails, by a
 * throw or by a promise that rejects. So the error also shows where the call came from, even if it was created
 * somewhere else. The caller gets the same error object. If many calls fail with one object, such as the reason of an
 * abort, its stack shows the place of each of these calls once. A value that is no Error comes out unchanged, and so
 * does an error that is frozen or whose stack is no text.
 * If func returns a Promise, the call returns another one, which settles in the same way, but can lack the members that
 * the first one has beside those of a Promise. Any other object with a method `then` comes back as it is, because a
 * call of this method can start its work, such as a query. An error with which it rejects gets no stack trace of the
 * call.
 * Every call takes a stack trace, also one that does not fail, so this costs time in code that runs often
 */
export function fixStackTrace<This, Args extends unknown[], Return>(
  func: (this: This, ...args: Args) => Return,
): (this: This, ...args: Args) => FixStackTraceResult<Return> {
  return function callWithStackTrace(
    this: This,
    ...args: Args
  ): FixStackTraceResult<Return> {
    // V8 writes the text of a stack only when something reads it for the first time. So a call that does not fail does
    // not pay for the text
    const errorOfCall = new Error()
    try {
      const result = func.apply(this, args)
      return (
        result instanceof Promise
          ? result.then(null, (error: unknown) => {
              addStackOfCall(error, errorOfCall)
              throw error
            })
          : result
      ) as FixStackTraceResult<Return>
    } catch (error) {
      addStackOfCall(error, errorOfCall)
      throw error
    }
  }
}

/** Adds the stack of the call to the error, unless the error shows the place of the call already */
function addStackOfCall(error: unknown, errorOfCall: Error): void {
  // A function can fail with any value, and only an Error has a stack
  if (!(error instanceof Error)) {
    return
  }
  // By its type, the stack is a string. But Error.prepareStackTrace of V8 can give any value
  const stack = (error as { stack?: unknown }).stack ?? ''
  const stackOfCall = getStackFrames(errorOfCall)
  // The first frame is that of callWithStackTrace itself. No frame follows if the engine has called it, such as by a
  // timer
  const [, frameOfCaller] = stackOfCall.split('\n')
  // Many calls can fail with one error object, such as the reason of an abort. If each call added its stack, the text
  // would grow with every call.
  // Whole lines are compared, because the position of one frame can begin with that of another one, like 1:12 with 1:1
  if (
    typeof stack === 'string' &&
    frameOfCaller &&
    !stack.split('\n').includes(frameOfCaller)
  ) {
    // An assignment would throw for a frozen error, and the caller would get that failure in place of this error
    Reflect.defineProperty(error, 'stack', {
      value: stack ? `${stack}\n${stackOfCall}` : stackOfCall,
      writable: true,
      configurable: true,
    })
  }
}
