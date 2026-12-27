import { describe, expect, expectTypeOf, it } from 'vitest'
import { isObservable } from './isObservable'
import { staticObservable } from './staticObservable'
import { Subject } from './Subject'
import type { IObservable } from './types'

describe('isObservable', () => {
  function test(value: unknown, expected: boolean) {
    expect(isObservable(value)).toBe(expected)
  }

  it('base', () => {
    test(null, false)
    test(undefined, false)
    test(false, false)
    test(0, false)
    test(0n, false)
    test('', false)
    test('subscribe', false)
    test(Symbol('subscribe'), false)
    test({}, false)
    test({ subscribe: 1 }, false)
    test({ subscribe() {} }, true)
    test(staticObservable(1), true)
    test(new Subject(), true)
    function func() {}
    test(func, false)
    func.subscribe = 1
    test(func, false)
    func.subscribe = () => {}
    test(func, true)
  })

  it('narrows a union of an observable and a value', () => {
    function narrow(
      value: IObservable<number> | string,
      subject: Subject<number> | null,
      any: unknown,
    ) {
      if (isObservable(value)) {
        expectTypeOf(value).toEqualTypeOf<IObservable<number>>()
      } else {
        expectTypeOf(value).toEqualTypeOf<string>()
      }
      if (isObservable(subject)) {
        expectTypeOf(subject).toEqualTypeOf<Subject<number>>()
      } else {
        expectTypeOf(subject).toEqualTypeOf<null>()
      }
      if (isObservable(any)) {
        expectTypeOf(any).toEqualTypeOf<IObservable<unknown>>()
      }
    }
    narrow('', null, null)
  })
})
