import { describe, it, expect } from 'vitest'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { AbortControllerReusable } from './AbortControllerReusable'

describe('AbortControllerReusable', () => {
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
