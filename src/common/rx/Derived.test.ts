import { describe, expect, it } from 'vitest'
import { Derived } from './Derived'
import { Subject } from './Subject'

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
})
