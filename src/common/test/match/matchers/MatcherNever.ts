import type { MatcherResult } from '../types'
import { Matcher } from '../Matcher'

export class MatcherNever extends Matcher<any> {
  match(): MatcherResult {
    return false
  }

  nameDefault(): string {
    return 'never'
  }
}
