import { expectedToString } from '../helpers'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { MatcherResult } from '../types'

export type MatcherInArgs<T> = MatcherArgs<T> & {
  /** The values that match */
  expected: Set<T>
}

/** Matches every value of a Set or of another list, compared as a Set does */
export class MatcherIn<T> extends Matcher<T, MatcherInArgs<T>> {
  constructor(
    args: Omit<MatcherInArgs<T>, 'expected'> & {
      expected: Set<T> | Iterable<T>
    },
  ) {
    const { expected } = args
    super({
      ...args,
      expected: expected instanceof Set ? expected : new Set(expected),
    })
  }

  override match(actual: T): MatcherResult {
    return this._args.expected.has(actual)
  }

  protected override nameDefault(): string {
    return `in(${expectedToString(this._args.expected)})`
  }
}
