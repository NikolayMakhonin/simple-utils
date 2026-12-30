import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import {
  AbortControllerReusable,
  type AbortControllerReusableOptions,
} from './AbortControllerReusable'

describe('AbortControllerReusable', () => {
  it('abort aborts the present signal and puts a new one in its place', () => {
    const abortController = new AbortControllerReusable()
    const signalFirst = abortController.signal
    const signalsSeen: IAbortSignalFast[] = []
    signalFirst.subscribe(() => {
      signalsSeen.push(abortController.signal)
    })
    abortController.abort('first')
    const signalSecond = abortController.signal
    expect(signalFirst.reason).toBe('first')
    expect(signalSecond.aborted).toBe(false)
    expect(signalsSeen).toEqual([signalSecond])
    abortController.abort()
    expect(signalSecond.reason).toBeInstanceOf(AbortError)
    expect(signalFirst.reason).toBe('first')
  })

  it('subscribe calls back for each abort until the returned function is called', () => {
    const abortController = new AbortControllerReusable()
    const reasons: unknown[] = []
    const unsubscribe = abortController.subscribe(reason => {
      reasons.push(reason)
    })
    abortController.abort('first')
    abortController.abort('second')
    unsubscribe()
    abortController.abort('third')
    expect(reasons).toEqual(['first', 'second'])
  })

  it('subscribe calls each callback also if another one throws, and its error goes to the code that aborts', () => {
    const abortController = new AbortControllerReusable()
    const error = new Error('error')
    const reasons: unknown[] = []
    abortController.subscribe(() => {
      throw error
    })
    abortController.subscribe(reason => {
      reasons.push(reason)
    })
    let thrown: unknown
    try {
      abortController.abort('first')
    } catch (o) {
      thrown = o
    }
    expect(thrown).toBe(error)
    expect(reasons).toEqual(['first'])
  })

  it('an abort of the option abortSignal is final', () => {
    const outer = new AbortControllerFast()
    const options = { abortSignal: outer.signal }
    const abortController = new AbortControllerReusable(options)
    const reasons: unknown[] = []
    function callback(reason: unknown) {
      reasons.push(reason)
    }
    abortController.subscribe(callback)
    abortController.abort('own')
    outer.abort('outer')
    const { signal } = abortController
    abortController.abort('late')
    expect(abortController.signal).toBe(signal)
    expect(signal.reason).toBe('outer')
    expect(reasons).toEqual(['own', 'outer'])
    abortController.subscribe(callback)()
    expect(reasons).toEqual(['own', 'outer', 'outer'])
    expect(new AbortControllerReusable(options).signal.reason).toBe('outer')
  })

  it('holds one subscription on the option abortSignal while somebody listens, also after many aborts, and none otherwise', () => {
    const abortSignal = new AbortSignalMock()
    const abortController = new AbortControllerReusable({ abortSignal })
    function abortMany() {
      for (let i = 0; i < 3; i++) {
        abortController.abort()
      }
    }
    abortMany()
    expect(abortSignal.subscriptionCount).toBe(0)
    const unsubscribe = abortController.subscribe(() => {})
    abortMany()
    expect(abortSignal.subscriptionCount).toBe(1)
    unsubscribe()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('a listener gets the reasons in their order, also if a callback of the signal aborts again', () => {
    function test(options?: AbortControllerReusableOptions) {
      const abortController = new AbortControllerReusable(options)
      const reasons: unknown[] = []
      abortController.signal.subscribe(() => {
        abortController.abort('second')
      })
      abortController.subscribe(reason => {
        reasons.push(reason)
      })
      abortController.abort('first')
      expect(reasons).toEqual(['first', 'second'])
    }
    test()
    test({ abortSignal: new AbortControllerFast().signal })
  })

  it('a listener that aborts during the notification of an abort aborts the next signal without an error', () => {
    const abortController = new AbortControllerReusable()
    const reasons: unknown[] = []
    const abortSignals: IAbortSignalFast[] = []
    const abortErrors: unknown[] = []
    abortController.subscribe(reason => {
      reasons.push(reason)
      if (abortSignals.length === 0) {
        abortSignals.push(abortController.signal)
        try {
          abortController.abort('second')
        } catch (error) {
          abortErrors.push(error)
        }
      }
    })
    const abortSignalFirst = abortController.signal
    abortController.abort('first')
    expect(abortErrors).toEqual([])
    expect(abortSignalFirst.reason).toBe('first')
    expect(abortSignals[0].reason).toBe('second')
    expect(abortController.signal.aborted).toBe(false)
    // An abort that a listener makes during the notification of another abort gets no notification of its own
    expect(reasons).toEqual(['first'])
  })
})
