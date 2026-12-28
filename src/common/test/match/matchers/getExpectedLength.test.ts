import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArrayLength } from './arrays'
import { matchOr } from './logic'
import { matchStringLength } from './strings'

describe('matchArrayLength and matchStringLength', () => {
  function test(
    length: number,
    args: Parameters<typeof matchArrayLength>[0],
    result: boolean,
  ) {
    const array = Array.from({ length }, () => 0)
    expect(match(array, matchArrayLength(args)).result).toBe(result)
    const text = 'a'.repeat(length)
    expect(match(text, matchStringLength(args)).result).toBe(result)
  }

  it('without args, only the length 0 is a mismatch', () => {
    test(0, undefined, false)
    test(0, null, false)
    test(1, null, true)
    test(100, null, true)
  })

  it('a number, options, and a matcher', () => {
    test(0, 0, true)
    test(1, 0, false)
    test(0, {}, true)
    test(0, { max: 2 }, true)
    test(2, { max: 2 }, true)
    test(3, { max: 2 }, false)
    test(2, matchOr(1, 2), true)
    test(3, matchOr(1, 2), false)
  })

  it('a value of a wrong type', () => {
    expect(match<unknown>({ length: 1 }, matchArrayLength()).cause).toBe(
      'Expected array, got object',
    )
    expect(match<unknown>([1], matchStringLength()).cause).toBe(
      'Expected string, got array',
    )
  })
})
