import type { Matcher, MatcherArgsName } from '../Matcher'
import type { Expected, MatcherResult } from '../types'
import { MatcherConvert } from './MatcherConvert'
import { MatcherCustom } from './MatcherCustom'

/**
 * Matches by a function, which gives true, false, or a text with the reason why the value does not match. The function
 * can get a value of a wrong type. If it throws an error, the check throws it too.
 * With a matcher in place of the function, it gives a new matcher with the same results under another name. The given
 * matcher keeps its own name
 */
export function matchCustom<T>(
  name: MatcherArgsName<T>,
  matcher: Matcher<T> | ((actual: T) => MatcherResult),
): MatcherCustom<T> {
  return new MatcherCustom({ matcher, name })
}

/**
 * Matches what the function convert makes of the value, for example one of its properties. The function can get a value
 * of a wrong type. If it throws an error, the check throws it too. To check the type first, wrap this matcher in
 * matchArrayWith or matchObjectWith
 */
export function matchConvert<Actual, Converted>(
  name: MatcherArgsName<Actual>,
  convert: (actual: Actual) => Converted,
  expected: Expected<Converted>,
) {
  return new MatcherConvert<Actual, Converted>({ name, convert, expected })
}
