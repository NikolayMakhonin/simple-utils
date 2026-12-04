import { describe, expect, it } from 'vitest'
import { waitObservable } from './waitObservable'
import { Subject } from './Subject'

describe('waitObservable', () => {
  it('an error of predicate rejects the wait and leaves the observable unsubscribed', async () => {
    const subject = new Subject<number>()
    const error = new Error('predicate error')
    const promise = waitObservable(subject, () => {
      throw error
    })
    expect(() => subject.emit(1)).not.toThrow()
    await expect(promise).rejects.toBe(error)
    expect(subject.hasListeners).toBe(false)
  })
})
