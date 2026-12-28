import { describe, expect, it } from 'vitest'
import { argsToString } from './helpers'
import { match } from './match'
import { Matcher, type MatcherArgs } from './Matcher'
import { matchInt } from './matchers/matchers'

type MatcherMultipleArgs = MatcherArgs<number> & {
  divisor?: number
  offset?: number
}

class MatcherMultiple extends Matcher<number, null | MatcherMultipleArgs> {
  override match(actual: number) {
    const { divisor = 1, offset = 0 } = this._args
    return (actual - offset) % divisor === 0
  }

  protected override nameDefault() {
    return `multiple${argsToString(this._args)}`
  }
}

describe('Matcher', () => {
  it('options are copied, and set gives a new matcher', () => {
    expect(new MatcherMultiple().toString()).toBe('multiple')
    expect(new MatcherMultiple(null).toString()).toBe('multiple')
    const args = { divisor: 2 }
    const matcherEven = new MatcherMultiple(args)
    args.divisor = 3
    const matcherOdd = matcherEven.set({ offset: 1 })
    expect(matcherEven.toString()).toBe('multiple({divisor: 2})')
    expect(matcherOdd.toString()).toBe('multiple({divisor: 2, offset: 1})')
    expect(match(4, matcherEven).result).toBe(true)
    expect(match(3, matcherOdd).result).toBe(true)
    expect(match(4, matcherOdd).result).toBe(false)
  })

  it('name gives a new matcher', () => {
    const matcher = new MatcherMultiple({ divisor: 2 })
    const matcherNamed = matcher.name('even')
    expect(matcherNamed.toString()).toBe('even')
    expect(matcher.toString()).toBe('multiple({divisor: 2})')
    const matcherWithValue = matcherNamed.name(actual => `even, got ${actual}`)
    expect(matcherWithValue.toString(3)).toBe('even, got 3')
    expect(matcherWithValue.toString()).toBe('even, got undefined')
    expect(matcherNamed.name().toString()).toBe('multiple({divisor: 2})')
    expect(matcherNamed.name('').toString()).toBe('multiple({divisor: 2})')
    expect(matcherNamed.toString()).toBe('even')
  })

  it('a new matcher has the class and the fields of the given one', () => {
    class MatcherList extends Matcher<number> {
      private readonly _values: number[]

      constructor(...values: number[]) {
        super()
        this._values = values
      }

      override match(actual: number) {
        return this._values.includes(actual)
      }

      protected override nameDefault() {
        return 'list'
      }
    }
    const matcher = new MatcherList(1, 2).name('few')
    expect(matcher).toBeInstanceOf(MatcherList)
    expect(match(2, matcher).result).toBe(true)
    expect(match(3, matcher).result).toBe(false)
  })

  it('the type of a matcher fits a value of a wider type', () => {
    expect(match<number | null>(1, matchInt()).result).toBe(true)
  })
})
