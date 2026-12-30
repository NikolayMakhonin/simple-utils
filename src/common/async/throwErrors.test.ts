import { describe, expect, it } from 'vitest'
import { throwErrors } from './throwErrors'

describe('throwErrors', () => {
  /** Gives what throwErrors throws for these errors */
  function getThrown(errors: unknown[]): unknown {
    let thrown: unknown
    try {
      throwErrors(errors, 'message')
    } catch (error) {
      thrown = error
    }
    return thrown
  }

  it('throws one error as it is, also a value that is no Error', () => {
    const error = new Error('error')
    expect(getThrown([error])).toBe(error)
    expect(getThrown(['text'])).toBe('text')
  })

  it('throws several errors as one AggregateError with the message, in their order', () => {
    const errors = [new Error('first'), 'second', new Error('third')]
    const thrown = getThrown(errors)
    expect(thrown).toBeInstanceOf(AggregateError)
    const aggregateError = thrown as AggregateError
    expect(aggregateError.message).toBe('message')
    expect(aggregateError.errors).toHaveLength(3)
    expect(aggregateError.errors.every((o, i) => o === errors[i])).toBe(true)
  })
})
