import { describe, expect, it } from 'vitest'
import { get } from './get'
import { staticObservable } from './staticObservable'
import { Subject } from './Subject'
import type { IObservable } from './types'

describe('get', () => {
  it('gives the value that a new listener gets at once', () => {
    for (const value of [null, undefined, 0, 'text', {}]) {
      expect(get(staticObservable(value))).toBe(value)
    }
    const several: IObservable<number> = {
      subscribe(listener) {
        void listener(1)
        void listener(2)
        return () => {}
      },
    }
    expect(get(several)).toBe(2)
  })

  it('gives undefined if a new listener gets no value at once', () => {
    const subject = new Subject<number>()
    expect(get(subject)).toBeUndefined()
    void subject.emit(1)
    expect(get(subject)).toBeUndefined()
  })

  it('starts the observable only for the time of the call', () => {
    let isStarted = false
    const subject = new Subject<number>({
      startStopNotifier: emit => {
        isStarted = true
        void emit(1)
        return () => {
          isStarted = false
        }
      },
    })
    expect(get(subject)).toBe(1)
    expect(isStarted).toBe(false)
  })
})
