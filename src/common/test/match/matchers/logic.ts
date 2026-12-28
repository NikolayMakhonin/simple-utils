import type { Expected } from '../types'
import { MatcherFew } from './MatcherFew'
import { MatcherNot } from './MatcherNot'

/** Matches a value that matches at least one of the expected values. If you pass none, it matches nothing */
export function matchOr<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'or', expecteds })
}

/** Matches a value that matches all expected values. If you pass none, it matches every value */
export function matchAnd<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'and', expecteds })
}

/** Like matchOr, but it stops at the first match, so a report does not show the expected values after it */
export function matchOrPipe<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'or', expecteds, pipe: true })
}

/**
 * Like matchAnd, but it stops at the first mismatch. So each matcher can rely on those before it, for example on a check
 * of the type
 */
export function matchAndPipe<T>(...expecteds: Expected<T>[]) {
  return new MatcherFew({ type: 'and', expecteds, pipe: true })
}

/** Matches every value that does not match the expected one */
export function matchNot<T>(expected: Expected<T>) {
  return new MatcherNot({ expected })
}
