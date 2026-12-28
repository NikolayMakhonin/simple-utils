import type { MatcherResult } from './types'

/**
 * The name of a matcher in a report. A function can make it from the value that the matcher had to match. For a matcher
 * inside a list, the function gets no value
 */
export type MatcherArgsName<T> = string | ((actual?: T) => string) | null

export type MatcherArgs<T> = {
  /** Without it, the name tells the kind of the matcher and its options, such as `number({min: 1})` */
  name?: null | MatcherArgsName<T>
}

/**
 * Stands for all values that fulfill a condition, such as all integers, while a plain expected value stands only for
 * itself. The functions match and check take both. Extend this class for a condition of your own. Your class must not have
 * `#` fields, because the methods set and name copy the fields of a matcher, and they cannot copy these
 */
export abstract class Matcher<
  Actual,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- With another default, a matcher that has options of its own, such as matchString, would not fit Matcher<string>
  Args extends null | undefined | MatcherArgs<Actual> = any,
> {
  /** The options. If the matcher was created without options, this object is empty */
  protected _args: NonNullable<Args>

  constructor(args?: Args) {
    this._args = { ...args } as NonNullable<Args>
  }

  /** Gives a new matcher with changed options. This matcher stays as it is */
  set(args: Partial<Args>): this {
    return this._copyWithArgs({ ...this._args, ...args })
  }

  /**
   * Gives a new matcher with another name. Without an argument, the new matcher has its default name. This matcher stays
   * as it is
   */
  name(name?: MatcherArgsName<Actual>): this {
    return this._copyWithArgs({ ...this._args, name })
  }

  private _copyWithArgs(args: NonNullable<Args>): this {
    // The constructor cannot create the copy, because in a class of your own it can take other parameters
    const matcher = Object.create(Object.getPrototypeOf(this) as object) as this
    for (const key in this) {
      if (Object.prototype.hasOwnProperty.call(this, key)) {
        matcher[key] = this[key]
      }
    }
    matcher._args = args
    return matcher
  }

  /**
   * Tells whether the value is as expected. The tested code can give a value of a wrong type, so check the type before
   * you use the value. An error that is thrown here does not count as a mismatch: the functions match and check throw
   * it too
   */
  abstract match(actual: Actual): MatcherResult

  /** Gives the name for a matcher whose options have none */
  protected abstract nameDefault(actual?: Actual): string

  /** Gives the name for a report. `actual` is the value that the matcher had to match, if there is one */
  toString(actual?: Actual): string {
    const { name } = this._args
    if (!name) {
      return this.nameDefault(actual)
    }
    return typeof name === 'string' ? name : name(actual)
  }
}
