// noinspection EqualityComparisonWithCoercionJS
// The option nonStrict compares with == on purpose, which the inspection reports

import { expectedToString } from '../helpers'
import { Matcher, type MatcherArgs } from '../Matcher'
import { matchPlainValue } from '../matchPlainValue'
import type { MatcherResultObject } from '../types'

export type MatcherIsArgs<T> = MatcherArgs<T> & {
  expected: T
  /** Accepts also every value for which `actual == expected` is true, such as undefined for null, or `"1"` for 1 */
  nonStrict?: null | boolean
}

/** Matches one value. Without nonStrict, it gives the same results as the plain value in place of this matcher */
export class MatcherIs<T> extends Matcher<T, MatcherIsArgs<T>> {
  override match(actual: T): MatcherResultObject {
    const { expected, nonStrict } = this._args
    // eslint-disable-next-line eqeqeq -- The option nonStrict is made for this comparison
    if (nonStrict && actual == expected) {
      return { result: true }
    }
    return matchPlainValue(actual, expected)
  }

  protected override nameDefault(): string {
    const { expected, nonStrict } = this._args
    return `${nonStrict ? 'isNonStrict' : 'is'}(${expectedToString(expected)})`
  }
}
