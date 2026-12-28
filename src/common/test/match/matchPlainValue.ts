import type { MatcherResultObject } from './types'

/** Compares two values as in a Set: NaN equals NaN, -0 equals 0, and an object equals only itself */
export function matchPlainValue(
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
