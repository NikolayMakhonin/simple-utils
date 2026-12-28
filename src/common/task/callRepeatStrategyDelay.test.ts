import { describe, expect, it } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { callRepeatStrategyDelay } from './callRepeatStrategyDelay'
import { createTask } from './TaskBase'
import type { TaskRepeatStrategyDelay } from './types'

describe('callRepeatStrategyDelay', () => {
  const { status } = createTask(() => {}, null)
  const reason = new Error('reason')

  function call(delay: TaskRepeatStrategyDelay, isAborted: boolean) {
    const abortController = new AbortControllerFast()
    if (isAborted) {
      abortController.abort(reason)
    }
    return callRepeatStrategyDelay(delay, status, abortController.signal)
  }

  it('gives what the function returns, without a promise if the function returns none', async () => {
    expect(call(() => 5, false)).toBe(5)
    expect(call(() => null, true)).toBeNull()
    expect(await call(() => Promise.resolve(5), false)).toBe(5)
  })

  it('the reason of the aborted signal as an error means -1', async () => {
    function throwReason(): never {
      throw reason
    }
    expect(call(throwReason, true)).toBe(-1)
    expect(await call(() => Promise.reject(reason), true)).toBe(-1)
    expect(() => call(throwReason, false)).toThrow(reason)
    await expect(call(() => Promise.reject(reason), false)).rejects.toBe(reason)
  })

  it('any other error is thrown, also undefined, which is the reason of a signal that is not aborted', async () => {
    const error = new Error('error')
    await expect(call(() => Promise.reject(error), true)).rejects.toBe(error)
    const rejected = call(() => Promise.reject(undefined), false)
    await expect(rejected).rejects.toBe(undefined)
  })

  it('a thenable whose method then returns nothing, which await accepts too', async () => {
    const thenable = {
      then(resolve: (value: number) => void) {
        resolve(5)
      },
    } as PromiseLike<number>
    expect(await call(() => thenable, false)).toBe(5)
  })
})
