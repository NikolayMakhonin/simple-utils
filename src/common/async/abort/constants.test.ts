import { describe, expect, it } from 'vitest'
import { AbortControllerFast, AbortError } from '@flemist/abort-controller-fast'
import { SUPPRESS_ABORT_ERROR } from './constants'

describe('SUPPRESS_ABORT_ERROR', () => {
  async function test(error: unknown, isSuppressed: boolean) {
    const promise = Promise.reject(error).catch(SUPPRESS_ABORT_ERROR)
    if (isSuppressed) {
      await expect(promise).resolves.toBeUndefined()
    } else {
      await expect(promise).rejects.toBe(error)
    }
  }

  it('base', async () => {
    const abortController = new AbortControllerFast()
    abortController.abort()
    await test(abortController.signal.reason, true)
    await test(new AbortError('aborted'), true)
    await test(new Error('failed'), false)
    await test(new DOMException('aborted', 'AbortError'), false)
    await test('reason', false)
    await test(undefined, false)
  })
})
