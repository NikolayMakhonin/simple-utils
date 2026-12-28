import type { Matcher } from '../Matcher'
import {
  MatcherNumber,
  type MatcherNumberArgs,
  type MatcherNumberArgsRange,
} from './MatcherNumber'

/**
 * Matches an integer, and with the option float also a number with a fraction. The number must not be less than min or
 * greater than max. NaN matches only with allowNaN, and an infinite number only with allowInfinity
 */
export function matchNumber(args?: null | MatcherNumberArgs) {
  return new MatcherNumber(args)
}

export type MatchIntArgs = MatcherNumberArgsRange

/** Like matchNumber without the option float, so a number with a fraction never matches */
export function matchInt(args?: null | MatchIntArgs) {
  return matchNumber({ ...args, float: false })
}

export type MatchFloatArgs = MatcherNumberArgsRange

/** Like matchNumber with the option float, so a number with a fraction matches too */
export function matchFloat(args?: null | MatchFloatArgs) {
  return matchNumber({ ...args, float: true })
}

// 10 years of 365.25 days in milliseconds
const DATE_DISTANCE_MAX = 315576000000

/**
 * Matches a date as an integer number of milliseconds, as Date.now() gives it. Without min or max, this limit is 10
 * years before or after the time of the call
 */
export function matchIntDate(options?: null | MatchIntArgs): Matcher<number> {
  // The time is read at each call, because a test can set another time for Date.now()
  const date = Date.now()
  return matchInt({
    ...options,
    name: options?.name ?? 'int date',
    min: options?.min ?? date - DATE_DISTANCE_MAX,
    max: options?.max ?? date + DATE_DISTANCE_MAX,
  })
}
