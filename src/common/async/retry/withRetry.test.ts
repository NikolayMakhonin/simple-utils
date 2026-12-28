import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { abortSignalToPromise } from 'src/common/async/abort/abortSignalToPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { LogLevel } from 'src/common/debug'
import { repeatStrategyRetry } from 'src/common/task/repeatStrategyRetry'
import type { TaskFuncOptions } from 'src/common/task/types'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { ClockMock } from 'src/common/time/clock'
import { withRetry } from './withRetry'

describe('withRetry', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe.each([
    ['without repeatStrategy', null],
    ['with a repeatStrategy that decides nothing', () => null],
  ])('%s', (_, repeatStrategy) => {
    it('calls func once and gives its result', async () => {
      const clock = new ClockMock()
      const calls: Partial<TaskFuncOptions>[] = []
      const result = await withRetry({
        func(options) {
          calls.push({ clock: options.clock, isFirst: options.isFirst })
          return 'the result'
        },
        clock,
        repeatStrategy,
      })
      expect(result).toBe('the result')
      expect(calls).toEqual([{ clock, isFirst: true }])
    })

    it('the signal of func aborts when the call has ended', async () => {
      const signals: IAbortSignalFast[] = []
      await withRetry({
        async func({ abortSignal }) {
          signals.push(abortSignal)
          await waitMicrotasks()
          expect(abortSignal.aborted).toBe(false)
        },
        repeatStrategy,
      })
      expect(signals.map(o => o.aborted)).toEqual([true])
    })

    it('an abort of abortSignal rejects with its reason, also if func gives a result after it', async () => {
      const abortController = new AbortControllerFast()
      const reason = new Error('the abort reason')
      const promise = withRetry({
        async func({ abortSignal }) {
          await abortSignalToPromise(abortSignal, { dontThrow: true })
          return 'the result'
        },
        abortSignal: abortController.signal,
        repeatStrategy,
      })
      abortController.abort(reason)
      await expect(promise).rejects.toBe(reason)
    })

    it('with an aborted abortSignal, rejects with its reason and does not call func', async () => {
      const abortController = new AbortControllerFast()
      const reason = new Error('the abort reason')
      abortController.abort(reason)
      const func = vi.fn()
      await expect(
        withRetry({
          func,
          abortSignal: abortController.signal,
          repeatStrategy,
        }),
      ).rejects.toBe(reason)
      expect(func).not.toHaveBeenCalled()
    })

    it('an error of func rejects the call, and is logged by logFuncError and logLevel', async () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
      const error = new Error('the failure')
      async function test(logLevel: LogLevel): Promise<void> {
        await expect(
          withRetry({
            func() {
              throw error
            },
            logLevel,
            logFuncError: () => LogLevel.warn,
            repeatStrategy,
          }),
        ).rejects.toBe(error)
      }
      await test(LogLevel.error)
      expect(consoleWarn).not.toHaveBeenCalled()
      await test(LogLevel.warn)
      expect(consoleWarn.mock.calls).toEqual([
        ['[TaskBase] the task function failed', error],
      ])
    })

    it('an error of successPredicate rejects the call', async () => {
      vi.spyOn(console, 'error').mockReturnValue()
      const error = new Error('the failure of successPredicate')
      await expect(
        withRetry({
          func: () => 'the result',
          successPredicate() {
            throw error
          },
          repeatStrategy,
        }),
      ).rejects.toBe(error)
    })
  })

  it('leaves no subscription on abortSignal', async () => {
    const abortSignal = new AbortSignalMock()
    let calls = 0
    const result = await withRetry({
      func() {
        calls++
        if (calls < 3) {
          throw new Error('[test] this call fails as planned')
        }
        return calls
      },
      abortSignal,
      repeatStrategy: repeatStrategyRetry({ delays: null }),
      logLevel: LogLevel.none,
    })
    expect(result).toBe(3)
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('the result has the type that func gives, also with a strategy for every result', () => {
    const repeatStrategy = repeatStrategyRetry({ delays: null })
    expectTypeOf(withRetry({ func: () => 1 })).toEqualTypeOf<Promise<number>>()
    expectTypeOf(withRetry({ func: () => 1, repeatStrategy })).toEqualTypeOf<
      Promise<number>
    >()
  })
})
