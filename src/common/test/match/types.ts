import type { Matcher } from './Matcher'

/** What is expected of a value: a plain value that it has to equal, or a matcher that has to accept it */
export type Expected<T> = T | Matcher<T>

/**
 * What a matcher tells about a value: true if it is as expected, or false if it is not. A text also means that it is not,
 * and gives the reason. An object can hold more details for the report
 */
export type MatcherResult = boolean | string | MatcherResultObject

export type MatcherResultObject = {
  /** Whether the value is as expected */
  result: boolean
  /** Why the value is not as expected. The report shows it */
  cause?: null | string
  /**
   * The results that have led to this one, such as those of the items of an array. A report shows only the mismatches of
   * a mismatch and only the matches of a match. If there are none, as for matchNot, it shows all
   */
  nested?: null | MatchResultNested[]
}

/** What the function match gives: whether and why the value matches, together with the two compared values */
export type MatchResult<T> = MatcherResultObject & {
  actual: T
  expected: Expected<T>
}

export type MatchResultNested = {
  /** Where the value is, such as the key of a property or the index of an item. The report shows it before the result */
  actualKey?: null | string | number
  /** Where the expected value is. The report does not show it */
  expectedKey?: null | string | number
  result: MatchResult<unknown>
}
