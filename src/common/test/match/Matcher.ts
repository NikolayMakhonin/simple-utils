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
 * itself. The functions match and check take both. Extend this class for a condition of your own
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

  /** Changes options of this matcher itself, and returns it */
  set(args: Partial<Args>): this {
    this._args = { ...this._args, ...args }
    return this
  }

  /** Changes the name of this matcher itself, and returns it. Without an argument, it gets its default name back */
  name(name?: MatcherArgsName<Actual>): this {
    this._args = { ...this._args, name }
    return this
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
