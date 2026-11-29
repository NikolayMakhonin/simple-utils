import { describe, it, expect } from 'vitest'
import { Priority, priorityCompare, priorityCreate } from './Priority'

describe('Priority', () => {
  it('base', () => {
    expect(
      priorityCompare(new Priority(-Infinity), new Priority(Infinity)),
    ).toBe(-1)
    expect(
      priorityCompare(new Priority(Infinity), new Priority(Infinity)),
    ).toBe(0)
  })

  it('errors', () => {
    expect(() => new Priority(NaN)).toThrow(
      '[Priority][constructor] order should not be NaN',
    )
    expect(() => priorityCreate(NaN, priorityCreate(1))).toThrow(
      '[Priority][constructor] order should not be NaN',
    )
  })
})
