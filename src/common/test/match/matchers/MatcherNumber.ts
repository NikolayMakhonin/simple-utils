import { argsToString } from '../helpers'
import { Matcher, type MatcherArgs } from '../Matcher'
import type { MatcherResult } from '../types'
import { getTypeMismatch } from './getTypeMismatch'

export type MatcherNumberArgsRange = MatcherArgs<number> & {
  /** The smallest number that matches */
  min?: null | number
  /** The greatest number that matches */
  max?: null | number
  /** Accepts Infinity and -Infinity too. If min or max is given, it applies to them as well */
  allowInfinity?: null | boolean
  /** Accepts NaN too, whatever min and max are */
  allowNaN?: null | boolean
}

export type MatcherNumberArgs = MatcherNumberArgsRange & {
  /** Accepts numbers with a fraction too, such as 1.5 */
  float?: null | boolean
}

/** Matches every integer. The options can narrow it to a range, or let other numbers match too */
export class MatcherNumber extends Matcher<
  number,
  null | undefined | MatcherNumberArgs
> {
  override match(actual: number): MatcherResult {
    return (
      getTypeMismatch(actual, 'number') ??
      getNumberMismatch(actual, this._args) ??
      true
    )
  }

  protected override nameDefault(): string {
    return `number${argsToString(this._args)}`
  }
}

/** Gives the reason why the number does not match, or null if it matches */
function getNumberMismatch(
  actual: number,
  { min, max, float, allowInfinity, allowNaN }: MatcherNumberArgs,
): string | null {
  if (Number.isNaN(actual)) {
    return allowNaN ? null : 'Expected number, got NaN'
  }
  if (!allowInfinity && !Number.isFinite(actual)) {
    return `Expected finite number, got ${actual}`
  }
  if (!float && Number.isFinite(actual) && !Number.isInteger(actual)) {
    return `Expected integer, got ${actual}`
  }
  return getBoundsMismatch(actual, min, max)
}

function getBoundsMismatch(
  actual: number,
  min: null | undefined | number,
  max: null | undefined | number,
): string | null {
  // The comparisons are negated, so that a bound of NaN rejects every number. With actual < min, it would reject none
  if (min != null && !(actual >= min)) {
    return `Expected number to be >= ${min}, got ${actual}`
  }
  if (max != null && !(actual <= max)) {
    return `Expected number to be <= ${max}, got ${actual}`
  }
  return null
}
