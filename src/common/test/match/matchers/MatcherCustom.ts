import type { MatcherResult } from '../types'
import { Matcher, type MatcherArgs } from '../Matcher'
import { isMatcher } from '../helpers'

export type MatchCustomArgs<T> = MatcherArgs<T> & {
  matcher: Matcher<T> | ((actual: T) => MatcherResult)
}

export class MatcherCustom<T> extends Matcher<T, MatchCustomArgs<T>> {
  match(actual: T): MatcherResult {
    const matcher = this._args.matcher
    if (isMatcher(matcher)) {
      return matcher.match(actual)
    }
    return matcher(actual)
  }

  nameDefault(): string {
    return 'custom'
  }
}
