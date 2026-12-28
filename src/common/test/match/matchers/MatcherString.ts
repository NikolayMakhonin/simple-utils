import { expectedToString } from '../helpers'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { MatcherResult } from '../types'
import { getTypeMismatch } from './getTypeMismatch'

export type MatchStringPattern = RegExp | ((actual: string) => MatcherResult)

export type MatcherStringArgs = MatcherArgs<string> & {
  /** Narrows the texts to those in which the regular expression finds something, or which the function accepts */
  pattern?: null | MatchStringPattern
}

/** Matches every text, or only those that match a pattern */
export class MatcherString extends Matcher<
  string,
  null | undefined | MatcherStringArgs
> {
  override match(actual: string): MatcherResult {
    return (
      getTypeMismatch(actual, 'string') ??
      matchPattern(actual, this._args.pattern)
    )
  }

  protected override nameDefault(): string {
    const { pattern } = this._args
    return pattern == null ? 'string' : `string(${expectedToString(pattern)})`
  }
}

function matchPattern(
  actual: string,
  pattern: null | undefined | MatchStringPattern,
): MatcherResult {
  // The method search always begins at the start of the text. The method test of a regular expression with the flag g or
  // y begins where its last call has ended, so it can miss a match
  return typeof pattern === 'function'
    ? pattern(actual)
    : pattern == null ||
        actual.search(pattern) >= 0 ||
        `Expected string to match ${String(pattern)}`
}
