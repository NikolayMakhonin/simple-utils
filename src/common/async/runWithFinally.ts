import { promiseFinally } from './promise/promiseFinally'
import type {
  NonThenable,
  PromiseLikeOrValue,
  PromiseOrValue,
  Thenable,
  ThenableOrValue,
} from 'src/common/types/common'
import { isPromiseLike } from './promise/isPromiseLike'
import { promiseLikeToPromise } from './promise/promiseLikeToPromise'

/**
 * Runs the code below as an async function would, but returns or throws without a promise
 * while init, func, and onFinally return no promise:
 * ```
 * const context = await init()
 * try {
 *   return await func(context)
 * } finally {
 *   await onFinally()
 * }
 * ```
 */
export function runWithFinally<Context, Result>(
  init: (() => ThenableOrValue<Context>) | null | undefined,
  func: (context: Context) => Thenable<Result>,
  onFinally: (() => unknown) | null | undefined,
): Promise<Result>
export function runWithFinally<Context, Result>(
  init: () => Thenable<Context>,
  func: (context: Context) => ThenableOrValue<Result>,
  onFinally: (() => unknown) | null | undefined,
): Promise<Result>
export function runWithFinally<
  Context extends NonThenable,
  Result extends NonThenable,
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- Finally takes the result of onFinally for its constraint to check, since a parameter of the type NonThenable would refuse an object without then, such as a Set, in the first pass of overload resolution, which matches by the subtype relation, and the overload below would type the call; the default serves explicit type arguments
  Finally extends NonThenable = NonThenable,
>(
  init: (() => Context) | null | undefined,
  func: (context: Context) => Result,
  onFinally: (() => Finally) | null | undefined,
): Result
export function runWithFinally<Context, Result>(
  init: (() => ThenableOrValue<Context>) | null | undefined,
  func: (context: Context) => ThenableOrValue<Result>,
  onFinally: (() => unknown) | null | undefined,
): PromiseOrValue<Result>
// eslint-disable-next-line sonarjs/function-return-type -- It returns without a promise while init, func, and onFinally return no promise, by design
export function runWithFinally<Context, Result>(
  init: (() => PromiseLikeOrValue<Context>) | null | undefined,
  func: (context: Context) => PromiseLikeOrValue<Result>,
  onFinally: (() => unknown) | null | undefined,
): PromiseOrValue<Result> {
  const contextOrPromise = init ? init() : (undefined as Context)
  if (!isPromiseLike(contextOrPromise)) {
    return promiseLikeToPromise(
      runFuncWithFinally(func, onFinally, contextOrPromise),
    )
  }
  return promiseLikeToPromise(contextOrPromise).then(context =>
    runFuncWithFinally(func, onFinally, context),
  )
}

// The part of runWithFinally after init, a function of the module, so that a call creates no closure and no context
// for func and onFinally: in a synchronous call this spared 64 bytes and 7 to 21% of the time
// eslint-disable-next-line sonarjs/function-return-type -- It returns without a promise while func and onFinally return no promise, by design
function runFuncWithFinally<Context, Result>(
  func: (context: Context) => PromiseLikeOrValue<Result>,
  onFinally: (() => unknown) | null | undefined,
  context: Context,
): PromiseLikeOrValue<Result> {
  if (!onFinally) {
    return func(context)
  }

  let result: Result
  try {
    const resultOrPromise = func(context)
    if (isPromiseLike(resultOrPromise)) {
      return promiseFinally(promiseLikeToPromise(resultOrPromise), onFinally)
    }
    result = resultOrPromise
  } catch (err) {
    const voidOrPromise = onFinally()
    if (!isPromiseLike(voidOrPromise)) {
      throw err
    }
    return promiseLikeToPromise(voidOrPromise).then(() => {
      throw err
    })
  }

  // Called after the try, because the catch above would call onFinally
  // a second time for an error that onFinally throws
  const voidOrPromise = onFinally()
  if (!isPromiseLike(voidOrPromise)) {
    return result
  }
  return promiseLikeToPromise(voidOrPromise).then(() => result)
}
