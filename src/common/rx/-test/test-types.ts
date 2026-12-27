// fallow-ignore-file unused-file -- tsc reads this file with the rest of src
// Compile-time checks of the types that the sources of a Derived give its function.
// A change that breaks the inference of these types fails the type check,
// because tsc reads this file with the rest of src. Nothing imports or runs it
import { expectTypeOf } from 'vitest'
import { Derived } from '../Derived'
import type {
  DerivedFunc,
  DerivedOrValueFunc,
  DerivedOrValuesFunc,
  Emit,
  Invalidate,
  IObservable,
  ObservableOrValue,
  Stores,
  Update,
} from '../types'
import { staticObservable } from '../staticObservable'
import { EMPTY_FUNC } from 'src/common/constants'
import { isObservable } from '../isObservable'

export function derivedOrValues<S extends Stores, T>(
  sources: S,
  func: DerivedOrValuesFunc<S, T>,
  initialValue?: T,
) {
  return new Derived(sources, values => func(values), {
    last: initialValue,
    hasLast: initialValue !== undefined,
  })
}

// eslint-disable-next-line sonarjs/function-return-type -- It gives a value for a value and an observable for an observable, by design
export function derivedOrValue<Value, T>(
  source: ObservableOrValue<Value>,
  func: DerivedOrValueFunc<Value, T>,
) {
  if (!isObservable(source)) {
    return func(source)
  }
  return new Derived([source], ([value]) => func(value))
}

export function derived<S extends Stores, T>(
  sources: S,
  func: DerivedFunc<S, T>,
  initialValue?: T,
) {
  return new Derived(sources, func, {
    last: initialValue,
    hasLast: initialValue !== undefined,
  })
}

new Derived([staticObservable(1), '2'], ([value1, value2]) => {
  expectTypeOf(value1).toEqualTypeOf<number>()
  expectTypeOf(value2).toEqualTypeOf<string>()
  return `${value1}${value2}`
}).subscribe(value => {
  expectTypeOf(value).toEqualTypeOf<string>()
})

// The result of this function fits the end of an asynchronous one too, so its type has to be given
new Derived<[IObservable<number>], () => number>(
  [staticObservable(1)],
  ([value]) =>
    () =>
      value,
).subscribe(func => {
  expectTypeOf(func).toEqualTypeOf<() => number>()
})

new Derived<[IObservable<number>, string], string>(
  [staticObservable(1), '2'],
  ([value1, value2], emit, update, invalidate) => {
    expectTypeOf(value1).toEqualTypeOf<number>()
    expectTypeOf(value2).toEqualTypeOf<string>()
    expectTypeOf(emit).toEqualTypeOf<Emit<string>>()
    expectTypeOf(update).toEqualTypeOf<Update<string>>()
    expectTypeOf(invalidate).toEqualTypeOf<Invalidate>()
  },
).subscribe(value => {
  expectTypeOf(value).toEqualTypeOf<string>()
})

new Derived([staticObservable(1), '2'], ([value1, value2], emit) => {
  expectTypeOf(value1).toEqualTypeOf<number>()
  expectTypeOf(value2).toEqualTypeOf<string>()
  expectTypeOf(emit).toEqualTypeOf<Emit<unknown>>()
}).subscribe(value => {
  expectTypeOf(value).toEqualTypeOf<unknown>()
})

derivedOrValues([staticObservable(1), '2'], ([value1, value2]) => {
  expectTypeOf(value1).toEqualTypeOf<number>()
  expectTypeOf(value2).toEqualTypeOf<string>()
  return `${value1}${value2}`
})

derivedOrValue(staticObservable(1), value => {
  expectTypeOf(value).toEqualTypeOf<number>()
  return String(value)
})

derivedOrValue(1, value => {
  expectTypeOf(value).toEqualTypeOf<number>()
  return String(value)
})

derived(
  [staticObservable(1), '2'],
  ([value1, value2], set) => {
    expectTypeOf(value1).toEqualTypeOf<number>()
    expectTypeOf(value2).toEqualTypeOf<string>()
    void set(`${value1}${value2}`)
    return EMPTY_FUNC
  },
  '',
).subscribe(value => {
  expectTypeOf(value).toEqualTypeOf<string>()
})
