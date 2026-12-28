import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult, MatcherResultObject } from '../types'
import { addNestedResult, type JoinedResult } from './addNestedResult'
import { getTypeMismatch } from './getTypeMismatch'

export type MatcherArrayItemArgs<T> = MatcherArgs<T[]> & {
  /** What each item has to match */
  expected: Expected<T>
  /** How many items the report lists at most. The default is 10 */
  maxReportItems?: null | number
}

/** Matches an array if each item is as expected. An empty array always matches */
export class MatcherArrayItem<T> extends Matcher<T[], MatcherArrayItemArgs<T>> {
  override match(actual: T[]): MatcherResult {
    return getTypeMismatch(actual, 'array') ?? matchItems(actual, this._args)
  }

  protected override nameDefault(): string {
    return `array item(${expectedToString(this._args.expected)})`
  }
}

function matchItems<T>(
  actual: T[],
  { expected, maxReportItems }: MatcherArrayItemArgs<T>,
): MatcherResultObject {
  const joined: JoinedResult = { result: true, nested: [] }
  for (let i = 0, len = actual.length; i < len; i++) {
    addNestedResult(joined, maxReportItems, match(actual[i], expected), i)
  }
  return joined
}
