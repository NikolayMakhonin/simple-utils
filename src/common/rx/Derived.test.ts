import { describe, expect, it } from 'vitest'
import { Derived } from './Derived'
import { Subject } from './Subject'
import type { IObservable } from './types'

describe('Derived', () => {
  it('a listener that throws on the first value leaves the sources unsubscribed', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    const derived = new Derived([source], ([value]) => value)
    const error = new Error('listener error')
    expect(() =>
      derived.subscribe(() => {
        throw error
      }),
    ).toThrow(error)
    expect(source.hasListeners).toBe(false)
    // No listener of the derived is left to throw into an emit of the source
    expect(() => source.emit(2)).not.toThrow()
  })

  it('an invalidation that comes back through the inner subscription throws', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 0,
    })
    const constant = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    // The function subscribes to the observable that the value of the source picks and passes
    // its invalidation on; for the value 1 it picks an observable that depends on the derived itself
    const derived: Derived<[Subject<number>], number> = new Derived(
      [source],
      ([value], emit, update, invalidate) =>
        (value === 0 ? constant : dependent).subscribe(emit, invalidate),
    )
    const dependent = new Derived([derived], ([value]) => value)
    const unsubscribe = derived.subscribe(() => {})

    expect(() => source.emit(1)).toThrow(
      '[Rx][Subject] Circular invalidate detected',
    )

    unsubscribe()
  })

  it('a derived that waits for its own first value through another one throws', () => {
    const source = new Subject<number>()
    const derived: Derived<[Subject<number>], number> = new Derived(
      [source],
      (values, emit, update, invalidate) =>
        dependent.subscribe(emit, invalidate),
    )
    const dependent = new Derived([derived], (values: number[]) => values[0])
    dependent.subscribe(() => {})
    expect(() => source.emit(1)).toThrow(
      '[Rx][Subject] Circular invalidate detected',
    )
  })

  it('an invalidation reaches each listener once, although many ways lead to it', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 0,
    })
    let observable: IObservable<number> = source
    // Each step doubles the number of the ways
    for (let i = 0; i < 10; i++) {
      const prev: IObservable<number> = observable
      observable = new Derived(
        [
          new Derived([prev], (values: number[]) => values[0]),
          new Derived([prev], (values: number[]) => values[0]),
        ],
        (values: number[]) => Math.max(...values),
      )
    }
    const events: string[] = []
    observable.subscribe(
      value => {
        events.push(`value ${value}`)
      },
      () => {
        events.push('invalidate')
      },
    )
    expect(events.at(-1)).toBe('value 0')
    events.length = 0
    source.invalidate()
    expect(events).toEqual(['invalidate'])
    events.length = 0
    void source.emit(1)
    // Each of the 31 observables emits once, and before that it invalidates once
    expect(events).toEqual([
      ...Array.from({ length: 31 }, () => 'invalidate'),
      'value 1',
    ])
  })

  it('computes nothing from an old and a new value if a listener changes another source', () => {
    const source1 = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'a1',
    })
    const source2 = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'b1',
    })
    const both = new Derived([source1, source2], (values: string[]) =>
      values.join('+'),
    )
    // This listener comes before the one of the derived below
    both.subscribe(value => {
      if (value === 'a2+b1') {
        void source2.emit('b2')
      }
    })
    const results: string[] = []
    const derived = new Derived([both, source2], (values: string[]) =>
      values.join(' and '),
    )
    derived.subscribe(value => {
      results.push(value)
    })
    void source1.emit('a2')
    expect(results).toEqual(['a1+b1 and b1', 'a2+b2 and b2'])
  })

  it('computes nothing from an old and a new value if a source passes on an old value that is out of date', () => {
    const source = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'a1',
    })
    // Passes the values of the source on later, as something asynchronous does
    let passOn!: () => void
    const delayed = new Subject<string>({
      emitLastEvent: true,
      startStopNotifier: (emit, _update, invalidate) =>
        source.subscribe(value => {
          passOn = () => {
            void emit(value)
          }
        }, invalidate),
    })
    const results: string[] = []
    const derived = new Derived([source, delayed], (values: string[]) =>
      values.join(' and '),
    )
    derived.subscribe(value => {
      results.push(value)
    })
    source.invalidate()
    passOn()
    // The value a1 of the second source counts as up to date until this call
    void source.emit('a2')
    expect(results).toEqual([])
    passOn()
    expect(results).toEqual(['a2 and a2'])
  })
})
