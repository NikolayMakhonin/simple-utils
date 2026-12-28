import { describe, expect, it } from 'vitest'
import { ValueState } from 'src/common/async/value-state/ValueState'
import { match } from '../match'
import { matchDeep } from './matchDeep'
import { matchInt } from './numbers'
import { matchString } from './strings'

describe('matchDeep', () => {
  function test(actual: unknown, expected: unknown, result: boolean) {
    expect(match(actual, matchDeep(expected)).result).toBe(result)
  }

  it('base', () => {
    test(null, null, true)
    test(undefined, null, true)
    test(1, 1, true)
    test(1, 2, false)
    test([], [], true)
    test([1, [2]], [1, [2]], true)
    test([1, [2]], [1, [3]], false)
    test({}, {}, true)
    test({ a: { b: 1 } }, { a: { b: 1 } }, true)
    test({ a: { b: 1 } }, { a: { b: 2 } }, false)
    test({ a: 1 }, {}, false)
    test({}, { a: 1 }, false)
  })

  it('class instances are compared by identity', () => {
    const date = new Date(1)
    test(date, date, true)
    test(new Date(1), new Date(1), false)
  })

  it('constructor and __proto__ keys', () => {
    test(
      JSON.parse('{"constructor": 1}'),
      JSON.parse('{"constructor": 1}'),
      true,
    )
    test(
      JSON.parse('{"constructor": 1}'),
      JSON.parse('{"constructor": 2}'),
      false,
    )
    test(JSON.parse('{"__proto__": 1}'), JSON.parse('{"__proto__": 1}'), true)
    test(JSON.parse('{"__proto__": 1}'), JSON.parse('{"__proto__": 2}'), false)
    test(JSON.parse('{"__proto__": 1}'), {}, false)
  })

  it('objects without prototype', () => {
    function create(value: number) {
      return { __proto__: null, a: value }
    }
    test(create(1), create(1), true)
    test(create(1), create(2), false)
    test({ a: 1 }, create(1), true)
  })

  it('__proto__ key of expected stays a key, not the prototype', () => {
    test({}, JSON.parse('{"__proto__": {"polluted": 1}}'), false)
    test({ polluted: 1 }, JSON.parse('{"__proto__": {"polluted": 1}}'), false)
  })

  it('missing __proto__ key of actual is undefined, not its prototype', () => {
    test({}, JSON.parse('{"__proto__": {}}'), false)
    test({}, JSON.parse('{"__proto__": null}'), true)
    test(JSON.parse('{"__proto__": {}}'), JSON.parse('{"__proto__": {}}'), true)
  })

  it('null and undefined match each other at every place', () => {
    test({ a: null }, { a: undefined }, true)
    test({}, { a: null }, true)
    test([undefined], [null], true)
    test([0], [null], false)
    const arrayWithHole: unknown[] = []
    arrayWithHole.length = 1
    test([null], arrayWithHole, true)
  })

  it('a matcher can stand at every place', () => {
    test(1, matchInt(), true)
    test({ a: [1, 2] }, { a: [matchInt(), 2] }, true)
    test({ a: ['1', 2] }, { a: [matchInt(), 2] }, false)
  })

  it('ValueState is compared by its properties', () => {
    const state = new ValueState({ value: { a: 1 }, hasValue: true })
    test(state, new ValueState({ value: { a: 1 }, hasValue: true }), true)
    test(state, new ValueState({ value: { a: 2 }, hasValue: true }), false)
    test(state, new ValueState({ value: { a: 1 }, hasValue: false }), false)
    const stateError = new ValueState({ error: { code: 1 } })
    test(stateError, new ValueState({ error: { code: 1 } }), true)
    test(stateError, new ValueState({ error: { code: 2 } }), false)
    test(new ValueState({ error: null }), new ValueState({}), true)
  })

  it('toExpected replaces a value by its key, and gets no matcher', () => {
    const keys: unknown[] = []
    const matcher = matchDeep(
      { a: 1, b: [2, { c: 3 }], d: matchInt() },
      (value, key) => {
        keys.push(key)
        return key === 'c' ? matchString() : value
      },
    )
    expect(keys).toEqual([null, 'a', 'b', 0, 1, 'c'])
    function testReplaced(value: unknown, result: boolean) {
      const actual = { a: 1, b: [2, { c: value }], d: 4 }
      expect(match(actual, matcher).result).toBe(result)
    }
    testReplaced('x', true)
    testReplaced(3, false)
  })

  it('toExpected also gets the values inside the value that it has given', () => {
    const calls: unknown[] = []
    matchDeep(1, (value, key) => {
      calls.push([key, value])
      return key === null ? { a: value } : value
    })
    expect(calls).toEqual([
      [null, 1],
      ['a', 1],
    ])
  })

  it('null as the result of toExpected stands for a missing value', () => {
    const matcher = matchDeep({ a: 1 }, (value, key) =>
      key === 'a' ? null : value,
    )
    expect(match({ a: undefined }, matcher).result).toBe(true)
    expect(match({ a: 1 }, matcher).result).toBe(false)
  })
})
