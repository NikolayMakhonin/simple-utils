import { describe, expect, it } from 'vitest'
import { objectTransform, type ObjectTransform } from './objectTransform'

describe('objectTransform', () => {
  function transform(value: unknown, func: ObjectTransform): unknown {
    return objectTransform(value, null, null, func)
  }

  function getSame(value: unknown): unknown {
    return value
  }

  it('gives a copy if transform changes nothing', () => {
    for (const value of [
      null,
      undefined,
      1,
      '',
      [],
      {},
      { a: [1, { b: null }] },
    ]) {
      expect(transform(value, getSame)).toEqual(value)
    }
    const inner = { b: 1 }
    const result = transform({ a: inner }, getSame) as { a: object }
    expect(result.a).not.toBe(inner)
  })

  it('does not copy objects of a class', () => {
    const date = new Date(1)
    expect(transform(date, getSame)).toBe(date)
    const result = transform({ a: [date] }, getSame) as { a: Date[] }
    expect(result.a[0]).toBe(date)
  })

  it('replaces each value, the outer ones first', () => {
    const value = { a: 1, b: [2, 3], c: { d: 4 } }
    const calls: unknown[][] = []
    const result = transform(value, (item: unknown, ...args) => {
      calls.push([item, ...args])
      if (item === 1) {
        return 'one'
      }
      return Array.isArray(item) ? [...(item as unknown[]), 'new'] : item
    })
    expect(result).toEqual({ a: 'one', b: [2, 3, 'new'], c: { d: 4 } })
    expect(calls.map(([item, keyOrIndex]) => [item, keyOrIndex])).toEqual([
      [value, null],
      [1, 'a'],
      [[2, 3], 'b'],
      [2, 0],
      [3, 1],
      ['new', 2],
      [{ d: 4 }, 'c'],
      [4, 'd'],
    ])
    expect(calls.map(([, , parent]) => parent)).toEqual([
      null,
      ...[value, value],
      ...[2, 3, 'new'].map(() => [2, 3, 'new']),
      value,
      { d: 4 },
    ])
  })

  it('passes transform itself as the last argument', () => {
    const transforms = new Set<unknown>()
    function collect(value: unknown, ...args: unknown[]) {
      transforms.add(args.at(-1))
      return value
    }
    transform([1], collect)
    expect([...transforms]).toEqual([collect])
  })

  it('keeps the key __proto__ as a key', () => {
    const result = transform(JSON.parse('{"__proto__": {"a": 1}}'), getSame)
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
    expect(Object.entries(result as object)).toEqual([['__proto__', { a: 1 }]])
  })
})
