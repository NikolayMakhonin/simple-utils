import { describe, expect, it } from 'vitest'
import { delay } from 'src/common/async/wait/delay'
import { EMPTY_FUNC } from 'src/common/constants'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { fixStackTrace } from './fixStackTrace'

describe('fixStackTrace', () => {
  it('a rejection is reported as unhandled if the caller ignores it, and only then', async () => {
    const unhandled: unknown[] = []
    function onUnhandledRejection(error: unknown) {
      unhandled.push(error)
    }
    process.on('unhandledRejection', onUnhandledRejection)
    const errorIgnored = new Error('ignored')
    try {
      void fixStackTrace(() => Promise.reject(errorIgnored))()
      const handled = fixStackTrace(() => Promise.reject(new Error('handled')))
      await handled().catch(EMPTY_FUNC)
      // Node.js reports the rejections after the last microtask, so a timer has to pass
      await delay(1)
    } finally {
      process.off('unhandledRejection', onUnhandledRejection)
    }
    expect(unhandled).toEqual([errorIgnored])
  })

  it('if the stack of the call shows no caller, the error stays as it is', () => {
    const error = new Error('x')
    const { stack } = error
    const throwing = fixStackTrace(() => {
      throw error
    })
    const { stackTraceLimit } = Error
    try {
      // With 1 frame, the stack of a call shows only the function of fixStackTrace itself
      for (const limit of [0, 1]) {
        Error.stackTraceLimit = limit
        expect(throwing).toThrow(error)
      }
    } finally {
      Error.stackTraceLimit = stackTraceLimit
    }
    expect(error.stack).toBe(stack)
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./fixStackTrace.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(455)
  })
})
