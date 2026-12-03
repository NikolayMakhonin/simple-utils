import type { MatchResult3 } from '../types'
import { Matcher, type MatcherArgs } from '../Matcher'
import { argsToString } from '../helpers'

export type MatchNumberArgsRange = MatcherArgs<number> & {
  min?: null | number
  max?: null | number
  allowInfinity?: null | boolean
  allowNaN?: null | boolean
}

export type MatchNumberArgs = MatchNumberArgsRange & {
  float?: null | boolean
}

export class MatcherNumber extends Matcher<
  number,
  MatchNumberArgs | undefined | null
> {
  match(actual: number): MatchResult3 {
    if (actual == null) {
      return `Expected number, got "${actual}"`
    }
    if (typeof actual !== 'number') {
      return `Expected number, got "${typeof actual}"`
    }
    if (this._args == null) {
      return Number.isFinite(actual) ? true : 'Expected finite number'
    }
    if (Number.isNaN(actual)) {
      return this._args.allowNaN ? true : `Expected not NaN`
    }
    if (!this._args.allowInfinity && !Number.isFinite(actual)) {
      return `Expected not Infinity`
    }
    const { min, max, float } = this._args
    if (!float && Number.isFinite(actual) && !Number.isInteger(actual)) {
      return `Expected integer, got "${actual}"`
    }
    // The negated comparisons reject every number for a bound of NaN,
    // which a plain comparison would let through
    if (min != null && !(actual >= min)) {
      return `Expected number to be >= ${min}, got ${actual}`
    }
    if (max != null && !(actual <= max)) {
      return `Expected number to be <= ${max}, got ${actual}`
    }
    return true
  }

  nameDefault(): string {
    return 'number' + argsToString(this._args)
  }
}
