import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult } from '../types'

export type MatcherConvertArgs<Actual, Converted> = MatcherArgs<Actual> & {
  convert: (actual: Actual) => Converted
  /** What the converted value has to match */
  expected: Expected<Converted>
}

/** Matches what a function makes of the value, for example the length of an array */
export class MatcherConvert<Actual, Converted> extends Matcher<
  Actual,
  MatcherConvertArgs<Actual, Converted>
> {
  override match(actual: Actual): MatcherResult {
    const { convert, expected } = this._args
    const result = match(convert(actual), expected)
    return { result: result.result, nested: [{ result }] }
  }

  protected override nameDefault(): string {
    return 'convert'
  }
}
