import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArrayWith } from './arrays'
import { matchCustom } from './custom'
import { matchObjectWith } from './objects'
import { matchAny } from './values'

describe('matchArrayWith and matchObjectWith', () => {
  it('the matcher gets only values of the right type', () => {
    const matcherItem = matchCustom<number[]>('first', o => o[0] === 1)
    expect(match([1], matchArrayWith(matcherItem)).result).toBe(true)
    expect(match([2], matchArrayWith(matcherItem)).result).toBe(false)
    expect(match<unknown>(null, matchArrayWith(matcherItem)).cause).toBe(
      'Expected array, got null',
    )
    const matcherId = matchCustom<{ id: number }>('id', o => o.id === 1)
    expect(match({ id: 1 }, matchObjectWith(matcherId)).result).toBe(true)
    expect(match({ id: 2 }, matchObjectWith(matcherId)).result).toBe(false)
    expect(match<unknown>([], matchObjectWith(matcherId)).cause).toBe(
      'Expected object, got array',
    )
  })

  it('the name is that of the matcher, also if it depends on the value', () => {
    const matcher = matchCustom<number[]>(
      o => `length ${o?.length}`,
      matchAny(),
    )
    expect(matchArrayWith(matcher).toString([1, 2])).toBe('length 2')
  })
})
