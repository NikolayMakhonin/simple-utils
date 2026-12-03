import { describe, it, expect } from 'vitest'
import { fixStackTrace } from './fixStackTrace'

describe('fixStackTrace', () => {
  function catchError(func: () => void): unknown {
    try {
      func()
    } catch (error) {
      return error
    }
    throw new Error('[test][catchError] the function did not throw')
  }

  it('wraps a thrown value other than an error, with that value as its cause', () => {
    const value = { code: 5 }
    const error = catchError(() => {
      fixStackTrace(() => {
        throw value
      })()
    })
    expect(error).toBeInstanceOf(Error)
    expect(error).toHaveProperty('cause', value)
  })

  it('appends the stack of the call to the stack of a thrown error', () => {
    const error = new Error('x')
    const stackOrig = error.stack!
    // Not a tail call: Safari drops the frame of a function that returns the result of a call
    function callerOfFixedFunc() {
      fixStackTrace(() => {
        throw error
      })()
    }
    expect(catchError(callerOfFixedFunc)).toBe(error)
    const stack = error.stack!
    expect(stack.startsWith(stackOrig)).toBe(true)
    expect(stack.substring(stackOrig.length)).toContain('callerOfFixedFunc')
  })
})
