import { expectedToString } from './helpers'
import type { MatchResult, MatchResultNested } from './types'

/**
 * Explains a result of the function match in a text: why the value does not match, what was expected, and what the value
 * is. If the value matches, the text tells what has matched
 */
export function matchResultToString(matchResult: MatchResult<unknown>): string {
  const { actual, expected, result, cause } = matchResult
  const expectedText = expectedToString(expected, actual)
  const reasons = getReasons(matchResult)
  if (reasons.length > 0) {
    return [cause ?? expectedText, ...reasons.map(nestedToString)].join('\n')
  }
  const actualText = expectedToString(actual)
  // Without a cause, the text begins with a line break. So in the message of an error, whose name stands in front of it,
  // the two values still stand one below the other
  return result
    ? `${actualText} matches ${expectedText}`
    : `${cause ?? ''}\nexpected: ${expectedText}\nactual: ${actualText}`
}

/** Gives the nested results that explain the result */
function getReasons({
  result,
  nested,
}: MatchResult<unknown>): MatchResultNested[] {
  if (nested == null) {
    return []
  }
  // The nested mismatches explain a mismatch, and the nested matches explain a match
  const reasons = nested.filter(o => o.result.result === result)
  // A matcher such as matchNot turns the result around, so its nested results are all opposite
  return reasons.length > 0 ? reasons : nested
}

function nestedToString({ actualKey, result }: MatchResultNested): string {
  const text = matchResultToString(result).replace(/\n/gu, '\n  ')
  if (actualKey == null) {
    return `| ${text.trimStart()}`
  }
  return text.startsWith('\n')
    ? `${actualKey}:${text}`
    : `${actualKey}: ${text}`
}
