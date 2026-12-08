import { describe, it, expect } from 'vitest'
import { AbortSignalMock } from './AbortSignalMock'

describe('AbortSignalMock', () => {
  it('base', () => {
    const abortSignal = new AbortSignalMock()
    expect(abortSignal.aborted).toBe(false)
    expect(abortSignal.reason).toBeUndefined()
    expect(() => {
      abortSignal.throwIfAborted()
    }).not.toThrow()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('subscriptionCount counts the subscriptions that are not unsubscribed yet, also after an unsubscribe called twice', () => {
    const abortSignal = new AbortSignalMock()
    const unsubscribeFirst = abortSignal.subscribe()
    const unsubscribeSecond = abortSignal.subscribe()
    expect(abortSignal.subscriptionCount).toBe(2)

    unsubscribeFirst()
    expect(abortSignal.subscriptionCount).toBe(1)

    unsubscribeFirst()
    expect(abortSignal.subscriptionCount).toBe(1)

    unsubscribeSecond()
    expect(abortSignal.subscriptionCount).toBe(0)
  })
})
