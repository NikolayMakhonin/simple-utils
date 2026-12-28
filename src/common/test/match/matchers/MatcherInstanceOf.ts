import { Matcher, type MatcherArgs } from '../Matcher'
import type { MatcherResult } from '../types'

export type MatcherInstanceOfArgs<T> = MatcherArgs<T> & {
  /** The class */
  expected: abstract new (...args: never[]) => T
}

/** Matches every object for which `actual instanceof expected` is true */
export class MatcherInstanceOf<T> extends Matcher<T, MatcherInstanceOfArgs<T>> {
  override match(actual: T): MatcherResult {
    const { expected } = this._args
    return actual instanceof expected || `Expected instance of ${expected.name}`
  }

  protected override nameDefault(): string {
    return `instanceOf(${this._args.expected.name})`
  }
}
