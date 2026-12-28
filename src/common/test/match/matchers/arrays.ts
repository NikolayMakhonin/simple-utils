import type { Matcher } from '../Matcher'
import type { Expected } from '../types'
import { getExpectedLength } from './getExpectedLength'
import { matchAndPipe } from './logic'
import { type MatchArray, MatcherArray } from './MatcherArray'
import { MatcherArrayItem } from './MatcherArrayItem'
import { matchPart } from './matchPart'
import { matchWithType } from './matchWithType'
import type { MatchIntArgs } from './numbers'

/**
 * Matches an array that has the expected items at the same places, and no other items. An array or an object among the
 * expected items matches only itself, so put a matcher in its place, such as matchArray. Without `expected`, it matches
 * every array
 */
export function matchArray<T extends unknown[]>(
  expected?: null | MatchArray<T>,
) {
  return new MatcherArray<T>({ expected })
}

/**
 * Like matchArray, but the array can have the expected items at any places, and other items too. One item can do for
 * several expected ones, so `[1]` matches `matchArrayIncludes([1, 1])`
 */
export function matchArrayIncludes<T extends unknown[]>(
  expected: MatchArray<T>,
) {
  return new MatcherArray<T>({ expected, matchType: 'includes' })
}

/**
 * Matches an array if each of its items is as expected.
 * @param expectedLength the same as for matchArrayLength. With null, the array can have any length
 */
export function matchArrayItem<T>(
  expectedLength: null | undefined | Expected<number> | MatchIntArgs,
  expected: Expected<T>,
): Matcher<T[]> {
  const matcherItem = new MatcherArrayItem<T>({ expected })
  return expectedLength == null
    ? matcherItem
    : matchAndPipe<T[]>(matchArrayLength(expectedLength), matcherItem)
}

/**
 * Matches an array by the number of its items, for example `matchArrayLength(3)` or `matchArrayLength({ max: 5 })`.
 * Without args, it matches every array that is not empty
 */
export function matchArrayLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  return matchArrayWith(
    matchPart<unknown[], number>(
      'array length',
      o => o.length,
      getExpectedLength(args),
    ),
  )
}

/** Checks that the value is an array, and then matches it with the matcher */
export function matchArrayWith<T extends unknown[]>(matcher: Matcher<T>) {
  return matchWithType('array', matcher)
}
