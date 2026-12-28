import { ValueState } from 'src/common/async/value-state/ValueState'
import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'
import { isMatcher } from '../helpers'
import type { Matcher } from '../Matcher'
import type { Expected } from '../types'
import { matchArray } from './arrays'
import { matchObject } from './objects'
import { matchIs, matchNullish } from './values'

/**
 * Gives what matchDeep has to expect in place of a value: a matcher, another value, or the value itself to keep it.
 * It gets the whole expected value first, with the key null. Then it gets each value inside what it has given, except
 * matchers, with the key of the property or the index of the item
 */
export type MatchDeepToExpected = (
  value: unknown,
  key: null | string | number,
) => unknown

/**
 * Matches a value with the same content. Plain objects, arrays, and ValueState are compared by everything inside them,
 * and any other object matches only itself. Here null and undefined match each other, while in matchObject and
 * matchArray they do not. A matcher can stand at any place inside `expected`.
 * @param toExpected can replace values inside `expected`, for example by matchers
 */
export function matchDeep<T>(
  expected?: null | Expected<T>,
  toExpected?: null | MatchDeepToExpected,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, matchOptional(matchDeep(value)) would be of the type unknown, which fits no property
): Matcher<any> {
  const deepExpected = toDeepExpected(expected, toExpected, null)
  return isMatcher(deepExpected) ? deepExpected : matchIs(deepExpected)
}

function toDeepExpected(
  value: unknown,
  toExpected: null | undefined | MatchDeepToExpected,
  key: null | string | number,
): unknown {
  const expected: unknown =
    toExpected && !isMatcher(value) ? toExpected(value, key) : value
  if (expected == null) {
    return matchNullish()
  }
  if (Array.isArray(expected)) {
    // The method map would leave the holes of a sparse array as they are, so they would not match null. With Array.from,
    // a check with a new matchDeep of a small object took 1.5 times as long
    const items: unknown[] = []
    for (let i = 0, len = expected.length; i < len; i++) {
      items.push(toDeepExpected(expected[i], toExpected, i))
    }
    return matchArray(items)
  }
  if (isPlainObject(expected) || expected instanceof ValueState) {
    const properties: Record<string, unknown> = {}
    Object.entries(expected).forEach(([name, item]: [string, unknown]) => {
      setOwnProperty(properties, name, toDeepExpected(item, toExpected, name))
    })
    return matchObject(properties)
  }
  return expected
}
