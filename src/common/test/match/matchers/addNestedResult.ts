import type {
  MatcherResultObject,
  MatchResult,
  MatchResultNested,
} from '../types'
import { MAX_REPORT_ITEMS_DEFAULT } from './constants'

/** The result of several nested values, such as the items of an array. Begin with `{ result: true, nested: [] }` */
export type JoinedResult = MatcherResultObject & {
  nested: MatchResultNested[]
}

/**
 * Adds the result of one nested value. The joined result is a match as long as all nested ones are. It holds only the
 * nested results that explain it, and not more than maxReportItems
 */
export function addNestedResult(
  joined: JoinedResult,
  maxReportItems: null | undefined | number,
  result: MatchResult<unknown>,
  actualKey: null | undefined | string | number,
  expectedKey = actualKey,
): void {
  if (joined.result && !result.result) {
    // The matches before the first mismatch do not explain it
    joined.result = false
    joined.nested = []
  }
  if (result.result !== joined.result) {
    return
  }
  const max = maxReportItems ?? MAX_REPORT_ITEMS_DEFAULT
  if (joined.nested.length < max) {
    joined.nested.push({ actualKey, expectedKey, result })
  } else if (!joined.result) {
    joined.cause = `More than ${max} mismatches, only the first ${max} are shown`
  }
}
