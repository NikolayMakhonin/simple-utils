import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { fixStackTrace } from './fixStackTrace'

/** Fails with the value */
type Fail = (value: unknown) => unknown

const WAYS: [name: string, fail: Fail][] = [
  [
    'throws',
    value => {
      throw value
    },
  ],
  ['returns a promise that rejects', value => Promise.reject(value)],
]

describe('fixStackTrace', () => {
  // This function must not return the result of the call. Safari drops the frame of a function that does so (a tail
  // call), and the tests look for this frame
  async function callerOfFixedFunc(fixedFunc: () => unknown): Promise<void> {
    const result = fixedFunc()
    await result
  }

  async function catchError(promise: Promise<void>): Promise<Error> {
    try {
      await promise
    } catch (error) {
      return error as Error
    }
    throw new Error('[test][catchError] the call did not fail')
  }

  /** Calls a function that fails with the value, and gives the error that its caller gets */
  function callFixed(fail: Fail, value: unknown): Promise<Error> {
    return catchError(callerOfFixedFunc(fixStackTrace(() => fail(value))))
  }

  it.each(WAYS)(
    'if func %s with a value that is no Error, the caller gets this value',
    async (_, fail) => {
      // The caller can tell such a value from others, like the reason of an abort, which can be any value
      for (const value of [undefined, 'cancelled', { code: 5 }]) {
        expect(await callFixed(fail, value)).toBe(value)
      }
    },
  )

  it.each(WAYS)(
    'if func %s with an error that was created elsewhere, the caller gets this error, with the stack of the call after its own one',
    async (_, fail) => {
      const error = new Error('x')
      const stackOrig = error.stack!
      expect(await callFixed(fail, error)).toBe(error)
      const stack = error.stack!
      expect(stack.startsWith(stackOrig)).toBe(true)
      expect(stack.substring(stackOrig.length)).toContain('callerOfFixedFunc')
      // Other code can still change the stack
      expect(Object.getOwnPropertyDescriptor(error, 'stack')).toEqual({
        value: stack,
        writable: true,
        enumerable: false,
        configurable: true,
      })
    },
  )

  it.each(WAYS)(
    'if func %s with an error that has no stack, the error gets only the stack of the call',
    async (_, fail) => {
      const error = new Error('x')
      error.stack = undefined
      expect(await callFixed(fail, error)).toBe(error)
      expect(error.stack).toContain('callerOfFixedFunc')
      // The stack of the call begins with the frame of the fixed function
      expect(error.stack).toMatch(/^.*callWithStackTrace/u)
    },
  )

  it('an error that func creates before its first wait shows the place of the call already, so it stays as it is', async () => {
    let stackOrig: string | undefined
    const error = await callFixed(() => {
      const errorOfFunc = new Error('x')
      stackOrig = errorOfFunc.stack
      throw errorOfFunc
    }, null)
    expect(error.stack).toContain('callerOfFixedFunc')
    expect(error.stack).toBe(stackOrig)
  })

  it.each(WAYS)(
    'if func %s with the same error in many calls, the error shows each place of a call once',
    async (_, fail) => {
      // The reason of an abort, a DOMException. Each engine keeps its stack in another way, and Safari gives it none
      const error = AbortSignal.abort().reason as Error
      const fixedFunc = fixStackTrace(() => fail(error))
      async function placeFirst() {
        const result = fixedFunc()
        await result
      }
      async function placeSecond() {
        const result = fixedFunc()
        await result
      }
      for (let i = 0; i < 3; i++) {
        expect(await catchError(placeFirst())).toBe(error)
        expect(await catchError(placeSecond())).toBe(error)
      }
      expect(error.stack).toContain('placeFirst')
      expect(error.stack).toContain('placeSecond')
      // The stack of each call begins with the frame of the fixed function
      expect(error.stack!.match(/callWithStackTrace/gu)).toHaveLength(2)
    },
  )

  it('a frame whose position only begins like that of the call counts as another place', async () => {
    async function getStackAfterCall(stackOrig: string | undefined) {
      const error = new Error('x')
      error.stack = stackOrig
      const { stack } = await callFixed(value => Promise.reject(value), error)
      return stack!.split('\n')
    }
    // Every call here comes from callerOfFixedFunc, so this frame is also the place of the second call
    const [, frameOfCaller] = await getStackAfterCall(undefined)
    expect(await getStackAfterCall(`${frameOfCaller}0`)).toContain(
      frameOfCaller,
    )
  })

  it.each(WAYS)(
    'if func %s with a frozen error, or with one whose stack is no text, the caller gets it unchanged',
    async (_, fail) => {
      const errorFrozen = Object.freeze(new Error('x'))
      const errorWithList = new Error('x')
      // Error.prepareStackTrace of V8 can give any value, such as a list of frames
      errorWithList.stack = [] as unknown as string
      for (const error of [errorFrozen, errorWithList]) {
        const { stack } = error
        expect(await callFixed(fail, error)).toBe(error)
        expect(error.stack).toBe(stack)
      }
    },
  )

  it('an error that passes a fixed function inside another one shows the places of both calls', async () => {
    const error = new Error('x')
    const fixedInner = fixStackTrace(() => Promise.reject(error))
    async function placeInner() {
      // After a wait, the stack of a call no longer holds the outer place, at least in Safari
      await Promise.resolve()
      const result = fixedInner()
      await result
    }
    const fixedOuter = fixStackTrace(placeInner)
    async function placeOuter() {
      const result = fixedOuter()
      await result
    }
    expect(await catchError(placeOuter())).toBe(error)
    expect(error.stack).toContain('placeInner')
    expect(error.stack).toContain('placeOuter')
  })

  it('calls func with this and the arguments, and gives its result, for a promise by another promise', async () => {
    function func(this: unknown, ...args: unknown[]): unknown[] {
      return [this, ...args]
    }
    const thisArg = {}
    expect(fixStackTrace(func).call(thisArg, 1, 2)).toEqual([thisArg, 1, 2])
    expect(await fixStackTrace(() => Promise.resolve(5))()).toBe(5)
  })

  it('an object with a method then that is no Promise comes back as it is, because a call of this method can start its work', () => {
    // Like a query that starts at the call of `then`, and that the caller can still change before
    const query = { then: vi.fn(), limit: vi.fn() }
    expect(fixStackTrace(() => query)()).toBe(query)
    expect(query.then).not.toHaveBeenCalled()
  })

  it('types: a generic function stays generic, and a promise loses what is no part of a promise', async () => {
    function read<Value>(value: Value): Promise<Value> {
      return Promise.resolve(value)
    }
    // The fixed form of a method can take the place of this method, so it needs the type of the method
    const fixedRead: typeof read = fixStackTrace(read)
    expect(await fixedRead(5)).toBe(5)

    type Cancellable = Promise<number> & { cancel: () => void }
    const fixedFunc = fixStackTrace(() => Promise.resolve(5) as Cancellable)
    expectTypeOf(fixedFunc()).toEqualTypeOf<Promise<number>>()
    expectTypeOf(fixStackTrace(String)).returns.toEqualTypeOf<string>()
  })
})
