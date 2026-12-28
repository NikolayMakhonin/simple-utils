import { describe, expect, it } from 'vitest'
import { ValueState } from 'src/common/async/value-state/ValueState'
import { match } from '../match'
import { matchValueState } from './matchValueState'

describe('matchValueState', () => {
  const state = new ValueState({ value: 1, hasValue: true })

  it('checks only the given properties', () => {
    expect(match(state, matchValueState({})).result).toBe(true)
    expect(match(state, matchValueState({ value: 1 })).result).toBe(true)
    expect(match(state, matchValueState({ value: 2 })).result).toBe(false)
    expect(match(state, matchValueState({ hasError: true })).result).toBe(false)
  })

  it('an object with the same properties, and one with others', () => {
    expect(match<unknown>({ value: 1 }, matchValueState({})).result).toBe(true)
    expect(match<unknown>({ other: 1 }, matchValueState({})).result).toBe(false)
    expect(match<unknown>({ loading: 1 }, matchValueState({})).result).toBe(
      false,
    )
  })
})
