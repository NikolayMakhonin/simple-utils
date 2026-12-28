import type { NumberRangeOptional } from 'src/common/types/common'
import { expectedToString } from '../helpers'
import type { Expected } from '../types'
import { matchArray } from './arrays'
import { matchCustom } from './custom'
import { matchAndPipe } from './logic'
import { matchNumber } from './numbers'
import { matchOptional } from './values'

export type MatchRangeValueOptions = {
  min?: null | number
  max?: null | number
  /** Lets the value be null or undefined too */
  optional?: null | boolean
  /** Lets the value have a fraction */
  float?: null | boolean
}

export type MatchRangeOptions = {
  /** Applies to both values. An option of `from` or `to` overrides the same one here */
  common?: null | MatchRangeValueOptions
  from?: null | MatchRangeValueOptions
  to?: null | MatchRangeValueOptions
}

/** Matches an array `[from, to]` of two integers, where `from` is not greater than `to` */
export function matchRange(options?: null | MatchRangeOptions) {
  const { common, from, to } = options ?? {}
  const expected = [matchRangeValue(common, from), matchRangeValue(common, to)]
  return matchAndPipe<NumberRangeOptional>(
    matchArray(expected),
    matchCustom('from <= to', actual => {
      const [actualFrom, actualTo] = actual
      return actualFrom != null && actualTo != null && actualFrom > actualTo
        ? `Expected from <= to, got [${actualFrom}, ${actualTo}]`
        : true
    }),
  ).name(() => `range ${expectedToString(expected)}`)
}

function matchRangeValue(
  common: null | undefined | MatchRangeValueOptions,
  own: null | undefined | MatchRangeValueOptions,
): Expected<number> {
  const defaults = common ?? {}
  const options = own ?? {}
  const matcher = matchNumber({
    min: options.min ?? defaults.min,
    max: options.max ?? defaults.max,
    float: options.float ?? defaults.float,
  })
  const isOptional = options.optional ?? defaults.optional
  return isOptional ? matchOptional(matcher) : matcher
}

const RANGE_DATE_YEAR_MIN = 2020
// 15 minutes in milliseconds
const RANGE_DATE_FUTURE_MAX = 900000

/**
 * Matches an array `[from, to]` of two dates in milliseconds. Without other limits in `common`, they have to lie between
 * the start of 2020 and 15 minutes after the call
 */
export function matchRangeDate(args?: null | MatchRangeOptions) {
  return matchRange({
    ...args,
    common: {
      ...args?.common,
      min: args?.common?.min ?? new Date(RANGE_DATE_YEAR_MIN, 0, 1).getTime(),
      max: args?.common?.max ?? Date.now() + RANGE_DATE_FUTURE_MAX,
    },
  }).name('range date')
}
