import { expectedToString } from '../helpers'
import { match } from '../match'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { Expected, MatcherResult, MatcherResultObject } from '../types'
import { addNestedResult, type JoinedResult } from './addNestedResult'
import { getTypeMismatch } from './getTypeMismatch'

export type MatchObject<T> = {
  [K in keyof T]: Expected<T[K]>
}

export type MatcherObjectArgs<T> = MatcherArgs<T> & {
  /** The expected properties. A missing property counts as undefined. Without this option, every object matches */
  expected?: null | MatchObject<T>
  /** Lets the object have other own properties too. Without this option, they are mismatches */
  ignoreExtraKeys?: null | boolean
  /** How many properties the report lists at most. The default is 10 */
  maxReportItems?: null | number
}

/** Matches an object by its properties. An array does not count as an object */
export class MatcherObject<T> extends Matcher<
  T,
  null | undefined | MatcherObjectArgs<T>
> {
  override match(actual: T): MatcherResult {
    return (
      getTypeMismatch(actual, 'object') ?? matchProperties(actual, this._args)
    )
  }

  protected override nameDefault(): string {
    const { expected, ignoreExtraKeys } = this._args
    return expected == null
      ? 'object'
      : `object ${ignoreExtraKeys ? 'includes' : 'equals'} ${expectedToString(expected)}`
  }
}

function matchProperties<T>(
  actual: T,
  { expected, ignoreExtraKeys, maxReportItems }: MatcherObjectArgs<T>,
): MatcherResultObject {
  if (expected == null) {
    return { result: true }
  }
  const joined: JoinedResult = { result: true, nested: [] }
  for (const key in expected) {
    if (Object.prototype.hasOwnProperty.call(expected, key)) {
      const result = match(getProperty(actual, key), expected[key])
      addNestedResult(joined, maxReportItems, result, key)
    }
  }
  if (!ignoreExtraKeys) {
    for (const key in actual) {
      if (
        Object.prototype.hasOwnProperty.call(actual, key) &&
        !Object.prototype.hasOwnProperty.call(expected, key)
      ) {
        const result = {
          actual: actual[key],
          expected: undefined,
          result: false,
          cause: 'Unexpected key',
        }
        addNestedResult(joined, maxReportItems, result, key)
      }
    }
  }
  return joined
}

function getProperty<T, Key extends keyof T>(
  obj: T,
  key: Key,
): T[Key] | undefined {
  // For an object without an own property __proto__, this key gives the prototype. It has to count as a missing property
  return key === '__proto__' && !Object.prototype.hasOwnProperty.call(obj, key)
    ? undefined
    : obj[key]
}
