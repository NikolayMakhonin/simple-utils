import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { promiseLikeToPromise } from 'src/common/async/promise/promiseLikeToPromise'
import type {
  PromiseLikeOrValue,
  PromiseOrValue,
} from 'src/common/types/common'
import { match } from './match'
import { matchResultToString } from './report'
import type { Expected } from './types'

/** The error of check for a value that is not as expected. Its message is a report of what does not match */
export class CheckError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CheckError'
  }
}

/**
 * Throws a CheckError if the value is not as expected: `check(actual)(expected)`. A matcher, such as matchInt(), stands
 * for all the values that it accepts. A plain value is compared as in a Set, so an object equals only itself. To
 * compare the content of plain objects and arrays, use matchDeep.
 * Before the throw, onError gets the error. If a matcher throws an error of its own, check throws this error
 */
export function check<T>(actual: T) {
  return function checkExpected(
    expected: Expected<T>,
    onError?: null | ((error: CheckError) => void),
  ): void {
    const matchResult = match(actual, expected)
    if (!matchResult.result) {
      const error = new CheckError(matchResultToString(matchResult))
      onError?.(error)
      throw error
    }
  }
}

/**
 * Calls func and checks what comes out: `checkFunc(func)(expectedValue, expectedError)`. A returned value has to match
 * expectedValue, and a thrown error has to match expectedError. If func returns a promise, the value or the error of the
 * promise is checked in the same way, and checkFunc returns a promise too.
 * It returns the value of func, or undefined after an expected error. An error that is not expected is thrown as it is.
 * If it does not match a given expectedError, the console shows the reason.
 * If func has to throw, pass matchNever() as expectedValue. Otherwise, a returned value that matches passes the check
 */
export function checkFunc<T>(
  func: () => PromiseLike<T>,
): (expectedValue: Expected<T>, expectedError?: Expected<unknown>) => Promise<T>
export function checkFunc<T>(
  func: () => T,
): (expectedValue: Expected<T>, expectedError?: Expected<unknown>) => T
export function checkFunc<T>(
  func: () => PromiseLikeOrValue<T>,
): (
  expectedValue: Expected<T>,
  expectedError?: Expected<unknown>,
) => PromiseOrValue<T>
export function checkFunc<T>(func: () => PromiseLikeOrValue<T>) {
  // eslint-disable-next-line sonarjs/function-return-type -- It returns without a promise if func returns no promise, by design
  return function checkFuncExpected(
    expectedValue: Expected<T>,
    expectedError?: Expected<unknown>,
  ): PromiseOrValue<T> {
    function onValue(value: T): T {
      check(value)(expectedValue)
      return value
    }

    function onError(error: unknown): T {
      if (expectedError == null) {
        throw error
      }
      const matchResult = match(error, expectedError)
      if (!matchResult.result) {
        // The thrown error does not tell what was expected
        console.error(
          `[test][checkFunc] the error is not as expected\n${matchResultToString(matchResult)}`,
        )
        throw error
      }
      return undefined as T
    }

    let valueOrPromise: PromiseLikeOrValue<T>
    try {
      valueOrPromise = func()
    } catch (error) {
      return onError(error)
    }
    return isPromiseLike(valueOrPromise)
      ? promiseLikeToPromise(valueOrPromise).then(onValue, onError)
      : onValue(valueOrPromise)
  }
}
