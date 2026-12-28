import { describe, expect, it } from 'vitest'
import { match } from '../match'
import type { Matcher } from '../Matcher'
import { matchAnd, matchAndPipe, matchNot, matchOr, matchOrPipe } from './logic'
import { MatcherFew } from './MatcherFew'

describe('matchOr and matchAnd', () => {
  it('an empty list matches as Array.prototype.some and every do', () => {
    expect(match(1, matchOr<number>()).result).toBe(false)
    expect(match(1, matchOrPipe<number>()).result).toBe(false)
    expect(match(1, matchAnd<number>()).result).toBe(true)
    expect(match(1, matchAndPipe<number>()).result).toBe(true)
  })

  function test(
    matcher: Matcher<number>,
    result: boolean,
    nestedResults: boolean[],
  ) {
    const matchResult = match(1, matcher)
    expect(matchResult.result).toBe(result)
    expect(matchResult.nested?.map(o => o.result.result)).toEqual(nestedResults)
  }

  it('one match is enough for or, and one mismatch for and', () => {
    test(matchOr(2, 3), false, [false, false])
    test(matchOr(2, 1, 3), true, [false, true, false])
    test(matchAnd(1, 1), true, [true, true])
    test(matchAnd(1, 2, 1), false, [true, false, true])
  })

  it('with pipe, the expected values after a certain result are not compared', () => {
    test(matchOrPipe(2, 1, 3), true, [false, true])
    test(matchOrPipe(2, 3), false, [false, false])
    test(matchAndPipe(1, 2, 1), false, [true, false])
    test(matchAndPipe(1, 1), true, [true, true])
  })

  it('an unknown type', () => {
    const matcher = new MatcherFew({ type: 'xor' as 'or', expecteds: [1] })
    expect(() => match(1, matcher)).toThrow('Unknown type "xor"')
  })
})

describe('matchNot', () => {
  it('base', () => {
    expect(match(1, matchNot(1)).result).toBe(false)
    expect(match(1, matchNot(2)).result).toBe(true)
    expect(match(1, matchNot(matchNot(1))).result).toBe(true)
  })
})
