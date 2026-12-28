import type { Matcher } from '../Matcher'
import { matchCustom } from './custom'
import { getTypeMismatch } from './getTypeMismatch'

/** The matcher gets only values of the type. A report shows it as if it stood alone */
export function matchWithType<T>(
  type: 'array' | 'object' | 'string',
  matcher: Matcher<T>,
): Matcher<T> {
  return matchCustom<T>(
    actual => matcher.toString(actual),
    actual => getTypeMismatch(actual, type) ?? matcher.match(actual),
  )
}
