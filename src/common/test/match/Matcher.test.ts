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
  it('options are copied, and set changes the matcher itself', () => {
    expect(new MatcherMultiple().toString()).toBe('multiple')
    expect(new MatcherMultiple(null).toString()).toBe('multiple')
    const args = { divisor: 2 }
    const matcher = new MatcherMultiple(args)
    args.divisor = 3
    expect(matcher.toString()).toBe('multiple({divisor: 2})')
    expect(matcher.set({ offset: 1 })).toBe(matcher)
    expect(matcher.toString()).toBe('multiple({divisor: 2, offset: 1})')
    expect(match(3, matcher).result).toBe(true)
    expect(match(4, matcher).result).toBe(false)
  })

  it('name changes the matcher itself', () => {
    const matcher = new MatcherMultiple({ divisor: 2 })
    expect(matcher.name('even')).toBe(matcher)
    expect(matcher.toString()).toBe('even')
    matcher.name(actual => `even, got ${actual}`)
    expect(matcher.toString(3)).toBe('even, got 3')
    expect(matcher.toString()).toBe('even, got undefined')
    expect(matcher.name().toString()).toBe('multiple({divisor: 2})')
    expect(matcher.name('').toString()).toBe('multiple({divisor: 2})')
  })

  it('the type of a matcher fits a value of a wider type', () => {
    expect(match<number | null>(1, matchInt()).result).toBe(true)
  })
})
