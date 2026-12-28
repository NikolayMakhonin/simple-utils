import { Matcher } from '../Matcher'
import type { MatcherResult } from '../types'

/** Matches every value, also undefined, which a missing property counts as */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- With unknown, matchOptional(matchAny()) would be of the type unknown, which fits no property
export class MatcherAny extends Matcher<any> {
  override match(): MatcherResult {
    return true
  }

  protected override nameDefault(): string {
    return 'any'
  }
}
