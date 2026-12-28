import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArrayWith } from './arrays'
import { matchConvert, matchCustom } from './custom'
import { matchInt } from './numbers'

describe('matchCustom', () => {
  it('a function', () => {
    const matcher = matchCustom<number>('custom', o =>
      o > 1 ? true : 'too small',
    )
    expect(match(2, matcher).result).toBe(true)
    expect(match(1, matcher).cause).toBe('too small')
  })

  it('a matcher gives its results under another name, and keeps its own', () => {
    const matcherSmall = matchInt({ max: 3 })
    const matcher = matchCustom('small', matcherSmall)
    expect(match(3, matcher).result).toBe(true)
    expect(match(4, matcher).cause).toBe('Expected number to be <= 3, got 4')
    expect(matcher.toString()).toBe('small')
    expect(matcherSmall.toString()).toBe('number({max: 3})')
  })
})

describe('matchConvert', () => {
  it('base', () => {
    const matcher = matchConvert('first', (o: number[]) => o[0], 1)
    expect(match([1, 2], matcher).result).toBe(true)
    expect(match([2, 1], matcher)).toMatchObject({
      result: false,
      nested: [{ result: { actual: 2, expected: 1, result: false } }],
    })
  })

  it('an error of the function is thrown, unless the type is checked first', () => {
    const matcher = matchConvert('first', (o: number[]) => o[0], 1)
    expect(() => match<unknown>(null, matcher)).toThrow(TypeError)
    expect(match<unknown>(null, matchArrayWith(matcher)).cause).toBe(
      'Expected array, got null',
    )
  })
})
