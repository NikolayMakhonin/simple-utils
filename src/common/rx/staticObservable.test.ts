import { describe, expect, it } from 'vitest'
import { staticObservable } from './staticObservable'

describe('staticObservable', () => {
  it('gives its value to each listener once, before subscribe returns', () => {
    const value = {}
    const observable = staticObservable(value)
    const events: unknown[] = []
    for (let i = 0; i < 2; i++) {
      const unsubscribe = observable.subscribe(
        o => {
          events.push(o)
        },
        () => {
          events.push('invalidate')
        },
      )
      expect(events).toHaveLength(i + 1)
      expect(events[i]).toBe(value)
      unsubscribe()
      unsubscribe()
    }
    expect(events).toHaveLength(2)
  })
})
