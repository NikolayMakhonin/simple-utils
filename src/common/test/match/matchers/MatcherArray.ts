import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type {
  Expected,
  MatcherResult,
  MatcherResultObject,
  MatchResultNested,
} from '../types'
import { addNestedResult, type JoinedResult } from './addNestedResult'
import { getTypeMismatch } from './getTypeMismatch'

export type MatchArray<T extends unknown[]> = Expected<T[number]>[]

export type MatcherArrayArgs<T extends unknown[]> = MatcherArgs<T> & {
  /** The expected items. Without them, every array matches */
  expected?: null | MatchArray<T>
  /**
   * With `equals`, the array has to have the expected items at the same places, and no other items. With `includes`, it
   * has to have an item for each expected one, wherever it is. One item can do for several expected ones, so `[1]`
   * includes `[1, 1]`. The default is `equals`
   */
  matchType?: null | 'equals' | 'includes'
  /** How many items the report lists at most. The default is 10 */
  maxReportItems?: null | number
}

/** Matches an array by its items */
export class MatcherArray<T extends unknown[]> extends Matcher<
  T,
  null | undefined | MatcherArrayArgs<T>
> {
  override match(actual: T): MatcherResult {
    return getTypeMismatch(actual, 'array') ?? matchItems(actual, this._args)
  }

  protected override nameDefault(): string {
    const { expected, matchType } = this._args
    return expected == null
      ? 'array'
      : `array ${matchType ?? 'equals'} ${expectedToString(expected)}`
  }
}

function matchItems<T extends unknown[]>(
  actual: T,
  { expected, matchType, maxReportItems }: MatcherArrayArgs<T>,
): MatcherResultObject {
  if (expected == null) {
    return { result: true }
  }
  switch (matchType ?? 'equals') {
    case 'equals':
      return matchEqualItems(actual, expected, maxReportItems)
    case 'includes':
      return matchIncludedItems(actual, expected, maxReportItems)
    default:
      throw new Error(
        `[test][MatcherArray] Unknown matchType "${String(matchType)}"`,
      )
  }
}

/** Matches each item with the expected one at the same place */
function matchEqualItems(
  actual: readonly unknown[],
  expected: readonly unknown[],
  maxReportItems: null | undefined | number,
): MatcherResultObject {
  if (actual.length !== expected.length) {
    return {
      result: false,
      cause: `Expected array length to be ${expected.length}, got ${actual.length}`,
    }
  }
  const joined: JoinedResult = { result: true, nested: [] }
  for (let i = 0, len = expected.length; i < len; i++) {
    addNestedResult(joined, maxReportItems, match(actual[i], expected[i]), i)
  }
  return joined
}

/** Matches each expected item with the first item that matches it, wherever it is */
function matchIncludedItems(
  actual: readonly unknown[],
  expected: readonly unknown[],
  maxReportItems: null | undefined | number,
): MatcherResultObject {
  const joined: JoinedResult = { result: true, nested: [] }
  for (let i = 0, len = expected.length; i < len; i++) {
    const { actualKey, result } = findItem(actual, expected[i])
    addNestedResult(joined, maxReportItems, result, actualKey, i)
  }
  return joined
}

function findItem(
  actual: readonly unknown[],
  expected: unknown,
): MatchResultNested {
  for (let i = 0, len = actual.length; i < len; i++) {
    const result = match(actual[i], expected)
    if (result.result) {
      return { actualKey: i, result }
    }
  }
  return {
    result: { actual, expected, result: false, cause: 'No item matches' },
  }
}
