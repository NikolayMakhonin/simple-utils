import { Matcher } from '../Matcher'
import type { MatcherResult } from '../types'

/** Matches no value */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, matchOptional(matchNever()) would be of the type unknown, which fits no property
export class MatcherNever extends Matcher<any> {
  override match(): MatcherResult {
    return false
  }

  protected override nameDefault(): string {
    return 'never'
  }
}
