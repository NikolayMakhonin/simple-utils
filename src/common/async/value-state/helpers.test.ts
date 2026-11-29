import { describe, it, expect } from 'vitest'
import {
  createValueState,
  resolveValueStatesFunc,
  toValueState,
  toValueStateError,
} from './helpers'

describe('resolveValueStatesFunc', () => {
  function sum(a: number, b: number) {
    return a + b
  }

  it('base', () => {
    expect(
      resolveValueStatesFunc([toValueState(1), toValueState(2)], sum),
    ).toMatchObject({
      value: 3,
      hasValue: true,
      loading: false,
      hasError: false,
    })
    expect(
      resolveValueStatesFunc(
        [toValueState(1), createValueState<number>({ loading: true })],
        sum,
      ),
    ).toMatchObject({
      value: undefined,
      hasValue: false,
      loading: true,
    })
    const funcError = new Error('func error')
    expect(
      resolveValueStatesFunc([toValueState(1)], () => {
        throw funcError
      }),
    ).toMatchObject({
      value: undefined,
      hasValue: false,
      error: funcError,
      hasError: true,
    })
    const stateError = new Error('state error')
    expect(
      resolveValueStatesFunc(
        [toValueStateError<number>(stateError), toValueState(2)],
        sum,
      ),
    ).toMatchObject({
      value: undefined,
      hasValue: false,
      error: stateError,
      hasError: true,
    })
  })

  it('errors', () => {
    expect(() =>
      resolveValueStatesFunc([toValueState(1), 2 as any], sum),
    ).toThrow('[resolveValueStates] values[1] should be a ValueState')
  })
})
