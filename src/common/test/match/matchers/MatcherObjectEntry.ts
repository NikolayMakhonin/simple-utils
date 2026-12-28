import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult, MatcherResultObject } from '../types'
import { addNestedResult, type JoinedResult } from './addNestedResult'
import { getTypeMismatch } from './getTypeMismatch'

export type MatchObjectEntry<T> = Expected<[keyof T, T[keyof T]]>

export type MatcherObjectEntryArgs<T> = MatcherArgs<T> & {
  /** What the array `[key, value]` of each own property has to match. Without this option, every object matches */
  expected?: null | MatchObjectEntry<T>
  /** How many properties the report lists at most. The default is 10 */
  maxReportItems?: null | number
}

/** Matches an object if each of its own properties is as expected. An object without properties always matches */
export class MatcherObjectEntry<T> extends Matcher<
  T,
  null | undefined | MatcherObjectEntryArgs<T>
> {
  override match(actual: T): MatcherResult {
    return getTypeMismatch(actual, 'object') ?? matchEntries(actual, this._args)
  }

  protected override nameDefault(): string {
    const { expected } = this._args
    return expected == null
      ? 'object entries'
      : `object entries(${expectedToString(expected)})`
  }
}

function matchEntries<T>(
  actual: T,
  { expected, maxReportItems }: MatcherObjectEntryArgs<T>,
): MatcherResultObject {
  if (expected == null) {
    return { result: true }
  }
  const joined: JoinedResult = { result: true, nested: [] }
  for (const key in actual) {
    if (Object.prototype.hasOwnProperty.call(actual, key)) {
      const entry: [keyof T, T[keyof T]] = [key, actual[key]]
      addNestedResult(joined, maxReportItems, match(entry, expected), key)
    }
  }
  return joined
}
