import type { MatcherResult } from '../types'
import { Matcher } from '../Matcher'

export class MatcherAny extends Matcher<any> {
  match(): MatcherResult {
    return true
  }

  nameDefault(): string {
    return 'any'
  }
}
