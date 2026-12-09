import type { PromiseLikeOrValue } from 'src/common/types/common'
import { isPromiseLike } from './isPromiseLike'

/**
 * Like promise.finally(onFinally), but for any object or function with a then method, which need not have finally,
 * and returns the promise as it is for a null or undefined onFinally. For a function onFinally, it returns what the
 * then method of the promise returns, typed as the promise. A member that the promise object alone has, such as one
 * assigned to it, is missing from that result despite its type
 */
export function promiseFinally<TPromise extends PromiseLike<unknown>>(
  promise: TPromise,
  onFinally: (() => PromiseLikeOrValue<void>) | null | undefined,
): TPromise {
  if (!onFinally) {
    return promise
  }

  return promise.then(
    result => {
      const voidOrPromise = onFinally()
      if (!isPromiseLike(voidOrPromise)) {
        return result
      }
      return resolveAfter(voidOrPromise, result)
    },
    (err: unknown) => {
      const voidOrPromise = onFinally()
      if (!isPromiseLike(voidOrPromise)) {
        throw err
      }
      return rejectAfter(voidOrPromise, err)
    },
  ) as TPromise
}

// The arrows that settle after the promise of onFinally live in these functions. In the callbacks, an arrow that
// captured the value or the reason made each call of a callback create a context of 40 bytes for it, also when
// onFinally returned no promise and the arrow was never created
function resolveAfter<T>(
  promise: PromiseLike<void>,
  result: T,
): PromiseLike<T> {
  return promise.then(() => result)
}

function rejectAfter(
  promise: PromiseLike<void>,
  err: unknown,
): PromiseLike<never> {
  return promise.then(() => {
    throw err
  })
}
