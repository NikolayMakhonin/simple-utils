import { describe, expect, it } from 'vitest'
import { expectedToString } from '../helpers'
import {
  matchArray,
  matchArrayIncludes,
  matchArrayItem,
  matchArrayLength,
} from './arrays'
import { matchConvert, matchCustom } from './custom'
import { matchAnd, matchNot, matchOr } from './logic'
import { matchArrayBuffer } from './matchArrayBuffer'
import { matchDeep } from './matchDeep'
import { MatcherObjectEntry } from './MatcherObjectEntry'
import { matchInt, matchIntDate, matchNumber } from './numbers'
import {
  matchObject,
  matchObjectEntries,
  matchObjectEntry,
  matchObjectKeys,
  matchObjectKeysNotNull,
  matchObjectPartial,
  matchObjectValues,
} from './objects'
import { matchRange, matchRangeDate } from './ranges'
import { matchString, matchStringLength, matchUuid } from './strings'
import {
  matchAny,
  matchBoolean,
  matchConstructor,
  matchIn,
  matchInstanceOf,
  matchIs,
  matchIsNonStrict,
  matchNever,
  matchNotNullish,
  matchNullish,
  matchRef,
  matchTypeOf,
} from './values'

describe('names of matchers in a report', () => {
  function test(matcher: unknown, name: string) {
    expect(expectedToString(matcher)).toBe(name)
  }

  it('without a name of its own, a matcher tells its kind and what it expects', () => {
    test(matchAny(), 'any')
    test(matchNever(), 'never')
    test(matchArray(), 'array')
    test(matchArray([1, matchInt()]), 'array equals [1, number]')
    test(matchArrayIncludes([1]), 'array includes [1]')
    test(matchArrayItem(null, matchInt()), 'array item(number)')
    test(matchObject(), 'object')
    test(matchObject({ a: 1 }), 'object equals {a: 1}')
    test(matchObjectPartial({ a: 1 }), 'object includes {a: 1}')
    test(new MatcherObjectEntry(), 'object entry')
    test(matchObjectEntry(matchAny()), 'object entry(any)')
    test(matchOr<number>(1, 2), 'or [1, 2]')
    test(matchAnd<number>(1, 2), 'and [1, 2]')
    test(matchNot(1), 'not(1)')
    test(matchIs('a'), 'is("a")')
    test(matchIsNonStrict(null), 'isNonStrict(null)')
    test(matchIn([1, 2]), 'in(Set [1, 2])')
    test(matchInstanceOf(Date), 'instanceOf(Date)')
    test(matchNumber(), 'number')
    test(matchNumber({ min: 1 }), 'number({min: 1})')
    test(matchString(), 'string')
    test(matchString(/a/u), 'string(/a/u)')
    test(matchRef(), 'ref')
    test(matchTypeOf('string'), 'typeof("string")')
    test(matchBoolean(), 'boolean')
    test(matchConstructor(Date), 'constructor(Date)')
    test(matchNullish(), 'nullish')
    test(matchNotNullish(), 'not(nullish)')
    test(matchArrayLength(2), 'array length(2)')
    test(matchStringLength({ max: 2 }), 'string length(number({max: 2}))')
    test(matchObjectKeys(matchAny()), 'object keys(any)')
    test(matchObjectKeysNotNull(matchAny()), 'object keys not null(any)')
    test(matchObjectValues(matchAny()), 'object values(any)')
    test(matchObjectEntries(matchAny()), 'object entries(any)')
    test(matchRange({ from: { min: 1 } }), 'range [number({min: 1}), number]')
    test(matchNever('nothing'), 'nothing')
    test(matchIntDate(), 'int date')
    test(matchRangeDate(), 'range date')
    test(matchUuid(), 'uuid')
    test(matchArrayBuffer(), 'array buffer')
    test(matchDeep(1).name('one'), 'one')
    test(matchDeep({ a: [1, 'b'] }), 'object equals {a: array equals [1, "b"]}')
    test(
      matchCustom(null, () => true),
      'custom',
    )
    test(
      matchConvert(null, o => o, 1),
      'convert',
    )
  })
})
