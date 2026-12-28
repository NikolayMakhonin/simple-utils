import { describe, expect, it } from 'vitest'
import { match } from '../match'
import { matchArray, matchArrayItem } from './arrays'
import { matchNumber } from './numbers'
import { matchObject, matchObjectEntry } from './objects'
import { matchString } from './strings'
import { matchAny, matchBoolean } from './values'

describe('the reason for a value of a wrong type', () => {
  function test(actual: unknown, matcher: unknown, cause: string) {
    expect(match(actual, matcher).cause).toBe(cause)
  }

  it('names the expected type and the actual one', () => {
    test(undefined, matchNumber(), 'Expected number, got undefined')
    test(null, matchNumber(), 'Expected number, got null')
    test('1', matchNumber(), 'Expected number, got string')
    test('true', matchBoolean(), 'Expected boolean, got string')
    test([], matchString(), 'Expected string, got array')
    test({}, matchArray(), 'Expected array, got object')
    test(1, matchArrayItem(null, 1), 'Expected array, got number')
    test([], matchObject(), 'Expected object, got array')
    test(null, matchObjectEntry(matchAny()), 'Expected object, got null')
  })
})
