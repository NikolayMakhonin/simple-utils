import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { staticObservable } from './staticObservable'
import { Subject } from './Subject'
import type { IObservable, Listener } from './types'
import { waitObservable } from './waitObservable'

// A wait that never ends fails after this timeout, and not only after the one of the project, which is two minutes
describe('waitObservable', { timeout: 5000 }, () => {
  const error = new Error('error')

  it('without predicate, gives the first value', async () => {
    await expect(waitObservable(staticObservable(1))).resolves.toBe(1)
    await expect(
      waitObservable(staticObservable(undefined)),
    ).resolves.toBeUndefined()

    const subject = new Subject<number>()
    const promise = waitObservable(subject)
    expect(subject.hasListeners).toBe(true)
    void subject.emit(2)
    // The wait has ended before emit returns
    expect(subject.hasListeners).toBe(false)
    void subject.emit(3)
    await expect(promise).resolves.toBe(2)
  })

  it('gives the first value for which predicate gives true, and tells predicate which value is the first one', async () => {
    const subject = new Subject<number>({ hasLast: true, last: 1 })
    const results = [false, null, undefined, true]
    const calls: unknown[][] = []
    const promise = waitObservable(subject, (...args) => {
      calls.push(args)
      return results[calls.length - 1]
    })
    for (const value of [2, 3, 4, 5]) {
      void subject.emit(value)
    }
    await expect(promise).resolves.toBe(4)
    expect(calls).toEqual([
      [1, true],
      [2, false],
      [3, false],
      [4, false],
    ])
  })

  it('an observable that gives several values at once', async () => {
    let unsubscribeCount = 0
    const observable: IObservable<number> = {
      subscribe(listener) {
        for (const value of [1, 2, 3]) {
          void listener(value)
        }
        return () => {
          unsubscribeCount++
        }
      },
    }
    const values: number[] = []
    const promise = waitObservable(observable, value => {
      values.push(value)
      return value === 2
    })
    expect(unsubscribeCount).toBe(1)
    await expect(promise).resolves.toBe(2)
    expect(values).toEqual([1, 2])
  })

  it('an abort rejects with its reason and unsubscribes from the observable', async () => {
    const abortController = new AbortControllerFast()
    const { signal } = abortController
    const subject = new Subject<number>()
    const promise = waitObservable(subject, null, signal)
    abortController.abort('reason')
    expect(subject.hasListeners).toBe(false)
    await expect(promise).rejects.toBe('reason')

    // Aborted before the call, so the call does not even subscribe
    const promiseAborted = waitObservable(staticObservable(1), null, signal)
    await expect(promiseAborted).rejects.toBe('reason')
  })

  it('an abort while the observable runs its method subscribe', async () => {
    const abortController = new AbortControllerFast()
    let isSubscribed = false
    const observable: IObservable<number> = {
      subscribe() {
        isSubscribed = true
        abortController.abort('reason')
        return () => {
          isSubscribed = false
        }
      },
    }
    const promise = waitObservable(observable, null, abortController.signal)
    expect(isSubscribed).toBe(false)
    await expect(promise).rejects.toBe('reason')
  })

  it('an error of predicate rejects the wait and leaves the observable unsubscribed', async () => {
    const subject = new Subject<number>()
    const promise = waitObservable(subject, () => {
      throw error
    })
    expect(() => subject.emit(1)).not.toThrow()
    await expect(promise).rejects.toBe(error)
    expect(subject.hasListeners).toBe(false)
  })

  it('leaves no subscription on the signal, however the wait ends', async () => {
    const signal = new AbortSignalMock()
    await waitObservable(staticObservable(1), null, signal)
    expect(signal.subscriptionCount).toBe(0)

    const subject = new Subject<number>()
    const promise = waitObservable(subject, null, signal)
    expect(signal.subscriptionCount).toBe(1)
    void subject.emit(1)
    expect(signal.subscriptionCount).toBe(0)
    await expect(promise).resolves.toBe(1)

    function throwError(): never {
      throw error
    }
    await expect(
      waitObservable(staticObservable(1), throwError, signal),
    ).rejects.toBe(error)
    expect(signal.subscriptionCount).toBe(0)
    await expect(
      waitObservable({ subscribe: throwError }, null, signal),
    ).rejects.toBe(error)
    expect(signal.subscriptionCount).toBe(0)
  })

  it('settles also if the observable throws when the wait unsubscribes from it', async () => {
    let emit!: Listener<number>
    const observable: IObservable<number> = {
      subscribe(listener) {
        emit = listener
        return () => {
          throw error
        }
      },
    }
    const results: unknown[] = []
    void waitObservable(observable).then(value => {
      results.push(value)
    })
    // The error goes to the code that emits
    expect(() => emit(1)).toThrow(error)
    await waitMicrotasks()
    expect(results).toEqual([1])
  })
})
