// noinspection EqualityComparisonWithCoercionJS
// The option nonStrict compares with == on purpose, which the inspection reports

import type { MatcherResult } from '../types'
import { Matcher, type MatcherArgs } from '../Matcher'
import { expectedToString } from '../helpers'

export type MatchIsArgs<T> = MatcherArgs<T> & {
  expected: T
  nonStrict?: null | boolean
}

export class MatcherIs<T> extends Matcher<T, MatchIsArgs<T>> {
  match(actual: T): MatcherResult {
    const { expected, nonStrict } = this._args
    // NaN matches NaN, as in a Set, which compares by SameValueZero,
    // and as match compares a plain expected value
    if (actual !== actual && expected !== expected) {
      return true
    }
    return nonStrict ? actual == expected : actual === expected
  }

  nameDefault(): string {
    return `is(${expectedToString(this._args.expected)})`
  }
}
