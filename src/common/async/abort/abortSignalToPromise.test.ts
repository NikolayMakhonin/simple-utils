import { describe, it, expect } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { abortSignalToPromise } from './abortSignalToPromise'

describe('abortSignalToPromise', () => {
  // A promise that settles in reaction to an abort settles within microtasks, so after a macrotask it still waits
  // exclusively when no abort settles it
  async function isPending(promise: Promise<unknown>): Promise<boolean> {
    const pending = Symbol('pending')
    const macrotask = new Promise(resolve => {
      setTimeout(resolve, 0, pending)
    })
    return (await Promise.race([promise, macrotask])) === pending
  }

  it('base', async () => {
    const reason = new Error('reason')

    const abortController = new AbortControllerFast()
    const promise = abortSignalToPromise(abortController.signal)
    expect(await isPending(promise)).toBe(true)
    abortController.abort(reason)
    await expect(promise).rejects.toBe(reason)

    const abortControllerAborted = new AbortControllerFast()
    abortControllerAborted.abort(reason)
    await expect(
      abortSignalToPromise(abortControllerAborted.signal),
    ).rejects.toBe(reason)

    const abortControllerDontThrow = new AbortControllerFast()
    const promiseDontThrow = abortSignalToPromise(
      abortControllerDontThrow.signal,
      { dontThrow: true },
    )
    abortControllerDontThrow.abort(reason)
    await expect(promiseDontThrow).resolves.toBeUndefined()
  })

  it('stays pending for a null signal and for a signal that never aborts, which keeps its subscription', async () => {
    expect(await isPending(abortSignalToPromise(null))).toBe(true)
    expect(await isPending(abortSignalToPromise(undefined))).toBe(true)

    const abortSignal = new AbortSignalMock()
    expect(await isPending(abortSignalToPromise(abortSignal))).toBe(true)
    expect(abortSignal.subscriptionCount).toBe(1)
  })
})
