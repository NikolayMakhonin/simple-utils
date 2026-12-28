import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult } from '../types'

export type MatcherNotArgs<T> = MatcherArgs<T> & {
  /** What the value must not match */
  expected: Expected<T>
}

/** Matches every value that does not match the expected one */
export class MatcherNot<T> extends Matcher<T, MatcherNotArgs<T>> {
  override match(actual: T): MatcherResult {
    const result = match(actual, this._args.expected)
    return { result: !result.result, nested: [{ result }] }
  }

  protected override nameDefault(): string {
    return `not(${expectedToString(this._args.expected)})`
  }
}
