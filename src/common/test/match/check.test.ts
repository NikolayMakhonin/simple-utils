import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { check, checkFunc, CheckError } from './check'
import {
  matchArray,
  matchCustom,
  matchInstanceOf,
  matchNever,
  matchNot,
  matchString,
} from './matchers/matchers'

// The tests check what is printed
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

function getErrorThrown(func: () => unknown): unknown {
  try {
    func()
  } catch (error) {
    return error
  }
  throw new Error('[test][getErrorThrown] func did not throw')
}

describe('check', () => {
  it('base', () => {
    check(1)(1)
    check([1])(matchArray([1]))
    expect(() => check(1)(2)).toThrow(CheckError)
    expect(() => check([1])(matchArray([2]))).toThrow(CheckError)
  })

  it('the report of a mismatch is the message of the error, and nothing is printed', () => {
    const error = getErrorThrown(() => check<unknown>(1)(matchString()))
    expect(String(error)).toBe(
      'CheckError: Expected string, got "number"\nexpected: string\nactual: 1',
    )
    expect(console.error).not.toHaveBeenCalled()
  })

  it('onError gets the thrown error, and is not called for a match', () => {
    const onError = vi.fn()
    check(1)(1, onError)
    expect(onError).not.toHaveBeenCalled()
    const error = getErrorThrown(() => check(1)(2, onError))
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toBe(error)
  })

  it('error of a matcher is thrown', () => {
    const matcher = matchCustom<unknown>('throws', () => {
      throw new Error('matcher error')
    })
    expect(() => check(1)(matcher)).toThrow('matcher error')
    expect(() => check(1)(matchNot(matcher))).toThrow('matcher error')
  })
})

describe('checkFunc', () => {
  it('base', async () => {
    expect(checkFunc(() => 1)(1)).toBe(1)
    expect(() => checkFunc(() => 1)(2)).toThrow(CheckError)
    expect(await checkFunc(() => Promise.resolve(1))(1)).toBe(1)
    await expect(checkFunc(() => Promise.resolve(1))(2)).rejects.toThrow(
      CheckError,
    )
  })

  function createThrowing(error: unknown) {
    return (): number => {
      throw error
    }
  }

  function createRejecting(error: unknown) {
    return () => Promise.reject<number>(error)
  }

  it('an error without expectedError is thrown as it is, and nothing is printed', async () => {
    const error = new Error('func error')
    expect(getErrorThrown(() => checkFunc(createThrowing(error))(1))).toBe(
      error,
    )
    await expect(checkFunc(createRejecting(error))(1)).rejects.toBe(error)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('a missing expectedError matches no error, not even undefined and null', () => {
    const funcUndefined = createThrowing(undefined)
    expect(getErrorThrown(() => checkFunc(funcUndefined)(1))).toBeUndefined()
    const funcNull = createThrowing(null)
    expect(getErrorThrown(() => checkFunc(funcNull)(1, null))).toBeNull()
  })

  it('an error that does not match expectedError is thrown as it is, and the reason is printed', async () => {
    const error = new Error('func error')
    const expectedError = matchInstanceOf(TypeError)
    const reason: unknown = expect.stringContaining(
      '\nExpected instance of TypeError\nexpected: instanceOf(TypeError)\nactual: Error: func error',
    )
    expect(
      getErrorThrown(() => checkFunc(createThrowing(error))(1, expectedError)),
    ).toBe(error)
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenLastCalledWith(reason)
    await expect(
      checkFunc(createRejecting(error))(1, expectedError),
    ).rejects.toBe(error)
    expect(console.error).toHaveBeenCalledTimes(2)
    expect(console.error).toHaveBeenLastCalledWith(reason)
  })

  it('an expected error, also a CheckError', async () => {
    const errors = [new TypeError('func error'), new CheckError('func error')]
    for (const error of errors) {
      const expectedError = matchInstanceOf(error.constructor as typeof Error)
      const func = createThrowing(error)
      expect(checkFunc(func)(1, expectedError)).toBeUndefined()
      const funcAsync = createRejecting(error)
      expect(await checkFunc(funcAsync)(1, expectedError)).toBeUndefined()
    }
    expect(console.error).not.toHaveBeenCalled()
  })

  it('matchNever demands an error', () => {
    const expectedError = matchInstanceOf(TypeError)
    expect(() => checkFunc(() => 1)(matchNever(), expectedError)).toThrow(
      CheckError,
    )
  })
})
