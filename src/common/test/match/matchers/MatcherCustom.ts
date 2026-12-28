import { isMatcher } from '../helpers'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { MatcherResult } from '../types'

export type MatcherCustomArgs<T> = MatcherArgs<T> & {
  matcher: Matcher<T> | ((actual: T) => MatcherResult)
}

/**
 * Matches by a function. If it gets a matcher in place of the function, it gives the same results as this matcher under
 * a name of its own, and the name of the given matcher stays as it is
 */
export class MatcherCustom<T> extends Matcher<T, MatcherCustomArgs<T>> {
  override match(actual: T): MatcherResult {
    const { matcher } = this._args
    return isMatcher(matcher) ? matcher.match(actual) : matcher(actual)
  }

  protected override nameDefault(): string {
    return 'custom'
  }
}
