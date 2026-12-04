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
})
