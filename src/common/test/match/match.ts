import { expectedToString, isMatcher } from './helpers'
import type { Matcher } from './Matcher'
import type { Expected, MatcherResultObject, MatchResult } from './types'

/** The error of match if a matcher returns something that is no result */
export class MatchInternalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MatchInternalError'
  }
}

/**
 * Tells whether a value is as expected, and why not. If a matcher throws an error, match throws it too.
 * A plain expected value is compared as in a Set: NaN equals NaN, -0 equals 0, and an object equals only itself
 */
export function match<T>(actual: T, expected: Expected<T>): MatchResult<T> {
  const { result, cause, nested } = isMatcher(expected)
    ? getResultObject(expected, expected.match(actual))
    : matchPlainValue(actual, expected)
  return { actual, expected, result, cause, nested }
}

function matchPlainValue(
  actual: unknown,
  expected: unknown,
): MatcherResultObject {
  if (actual === expected || Object.is(actual, expected)) {
    return { result: true }
  }
  // A report can show the same text for both objects, so it needs the reason
  const cause =
    isObject(actual) && isObject(expected)
      ? 'An object matches only itself, not another one with the same content'
      : null
  return { result: false, cause }
}

function isObject(value: unknown): boolean {
  return typeof value === 'object' && value != null
}

// The type of matcherResult is unknown, because a matcher that is written without TypeScript can return anything
function getResultObject(
  matcher: Matcher<unknown>,
  matcherResult: unknown,
): MatcherResultObject {
  if (typeof matcherResult === 'boolean') {
    return { result: matcherResult }
  }
  if (typeof matcherResult === 'string') {
    return { result: false, cause: matcherResult }
  }
  const resultObject = matcherResult as null | undefined | MatcherResultObject
  if (typeof resultObject?.result !== 'boolean') {
    // If a wrong result, such as the promise of an async function, counted as a mismatch, matchNot would accept any value
    throw new MatchInternalError(
      `[test][match] the matcher ${matcher.toString()} returned no result: ${expectedToString(matcherResult)}`,
    )
  }
  return resultObject
}
