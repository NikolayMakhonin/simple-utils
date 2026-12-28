import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult, MatchResultNested } from '../types'

export type MatcherFewArgs<T> = MatcherArgs<T> & {
  /** With `and`, the value has to match all expected values, and with `or`, at least one of them */
  type: 'or' | 'and'
  /** If the list is empty, `and` matches every value, and `or` matches none */
  expecteds: Expected<T>[]
  /**
   * Stops as soon as the result is certain: with `and` at the first mismatch, and with `or` at the first match. So a
   * matcher can rely on those before it in the list, for example on a check of the type. A report shows only the results
   * up to this place
   */
  pipe?: null | boolean
}

/** Matches a value with several expected values */
export class MatcherFew<T> extends Matcher<T, MatcherFewArgs<T>> {
  override match(actual: T): MatcherResult {
    const { type, expecteds, pipe } = this._args
    const emptyResult = getEmptyResult(type)
    let result = emptyResult
    const nested: MatchResultNested[] = []
    for (let i = 0, len = expecteds.length; i < len; i++) {
      const matchResult = match(actual, expecteds[i])
      const key = `<${type} ${i}>`
      nested.push({ actualKey: key, expectedKey: key, result: matchResult })
      if (matchResult.result !== emptyResult) {
        // One mismatch decides the result of `and`, and one match decides that of `or`
        result = !emptyResult
        if (pipe) {
          break
        }
      }
    }
    return { result, nested }
  }

  protected override nameDefault(): string {
    const { type, expecteds } = this._args
    return `${type} ${expectedToString(expecteds)}`
  }
}

/** Gives the result for an empty list of expected values, as the methods `every` and `some` do for an empty array */
function getEmptyResult(type: 'and' | 'or'): boolean {
  switch (type) {
    case 'and':
      return true
    case 'or':
      return false
    default:
      throw new Error(`[test][MatcherFew] Unknown type "${String(type)}"`)
  }
}
