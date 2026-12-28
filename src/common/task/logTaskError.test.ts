import { afterEach, describe, expect, it, vi } from 'vitest'
import { AbortError } from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug'
import { logTaskError } from './logTaskError'

describe('logTaskError', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Checks which method of the console writes the error. With null, none of them does */
  function test(
    error: unknown,
    options: Parameters<typeof logTaskError>[2],
    method: null | 'error' | 'warn' | 'log',
  ) {
    const calls: unknown[] = []
    const methods = ['error', 'warn', 'log'] as const
    methods.forEach(name => {
      vi.spyOn(console, name).mockImplementation((...args) => {
        calls.push([name, ...args])
      })
    })
    logTaskError('message', error, options)
    expect(calls).toEqual(method == null ? [] : [[method, 'message', error]])
  }

  const error = new Error('error')
  const abortError = new AbortError()

  it('without options, an AbortError has the level debug, and any other error the level error', () => {
    test(error, null, 'error')
    test(error, {}, 'error')
    test(undefined, undefined, 'error')
    test(abortError, null, 'log')
  })

  it('logFuncError gives another level, null for the default one, or false for none', () => {
    test(error, { logFuncError: () => LogLevel.error }, 'error')
    test(error, { logFuncError: () => LogLevel.warn }, 'warn')
    test(error, { logFuncError: () => LogLevel.debug }, 'log')
    test(abortError, { logFuncError: () => LogLevel.error }, 'error')
    test(error, { logFuncError: () => null }, 'error')
    test(abortError, { logFuncError: () => null }, 'log')
    test(error, { logFuncError: () => false }, null)
  })

  it('logLevel leaves out the levels with a greater number, and without it, no level is left out', () => {
    function logFuncError() {
      return LogLevel.warn
    }
    test(error, { logLevel: LogLevel.none }, null)
    test(error, { logLevel: LogLevel.error }, 'error')
    test(error, { logLevel: LogLevel.error, logFuncError }, null)
    test(error, { logLevel: LogLevel.warn, logFuncError }, 'warn')
    test(abortError, { logLevel: LogLevel.warn }, null)
    test(abortError, { logLevel: LogLevel.debug }, 'log')
    test(abortError, { logLevel: null }, 'log')
  })
})
