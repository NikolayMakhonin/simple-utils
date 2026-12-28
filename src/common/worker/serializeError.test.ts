import { AbortError } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { TimeoutError } from 'src/common/async/timeout/TimeoutError'
import {
  deserializeError,
  ErrorSerializedType,
  serializeError,
} from './serializeError'
import { WorkerError, WorkerErrorType } from './WorkerError'

type TestError = Error & {
  code?: unknown
  callback?: () => void
  errors?: TestError[]
}

function createError(message: string, props: Partial<TestError>): TestError {
  const error: TestError = new Error(message)
  error.code = props.code
  error.callback = props.callback
  return error
}

/** Gives what a thrown value becomes in another thread */
function sendThrown(thrown: unknown): TestError {
  return deserializeError(structuredClone(serializeError(thrown))) as TestError
}

describe('deserializeError', () => {
  it('restores the properties of an error', () => {
    const error = createError('msg', { code: 5 })
    const result = deserializeError(serializeError(error)) as TestError
    expect(result).toBeInstanceOf(Error)
    expect(result.message).toBe('msg')
    expect(result.code).toBe(5)
    expect(result.stack).toBe(error.stack)
  })

  it('__proto__ in props does not change the prototype of the error', () => {
    const result = deserializeError({
      type: ErrorSerializedType.generic,
      error: new Error('msg'),
      props: JSON.parse(
        '{"__proto__": {"polluted": 1, "message": "fake"}, "code": 5}',
      ) as Record<string, unknown>,
    }) as TestError
    expect(Object.getPrototypeOf(result)).toBe(Error.prototype)
    expect(result).toBeInstanceOf(Error)
    expect(result).not.toHaveProperty('polluted')
    expect(result.message).toBe('msg')
    expect(result.code).toBe(5)
    expect({}).not.toHaveProperty('polluted')
  })

  it('restores the message of an error that a structured clone turns into a plain object', () => {
    // An error as Node.js passes it from a worker thread: an object with the prototype of an error, whose message is not
    // enumerable
    const error: unknown = Object.create(Error.prototype, {
      message: { value: 'msg', writable: true, configurable: true },
    })
    const result = sendThrown(error)
    expect(result).toBeInstanceOf(Error)
    expect(result.message).toBe('msg')
  })
})

describe('serializeError', () => {
  // Caches keep these values in files. If a value changed, the errors that they have kept would lose their class
  it.each([
    ['abort', new AbortError('msg')],
    ['timeout', new TimeoutError('msg')],
    ['worker', new WorkerError(WorkerErrorType.closed, 'msg')],
    ['aggregate', new AggregateError([], 'msg')],
    ['generic', new Error('msg')],
    ['generic', 'text'],
  ])('gives the type %s to %s', (type, error) => {
    expect(serializeError(error).type).toBe(type)
  })

  it.each([
    new Error('msg'),
    new TypeError('msg'),
    new AbortError('msg'),
    new TimeoutError('msg'),
    new WorkerError(WorkerErrorType.closed, 'msg'),
    new DOMException('msg of the platform', 'AbortError'),
  ])(
    '%s keeps its class and its properties across a structured clone',
    error => {
      const result = sendThrown(error)
      expect(Object.getPrototypeOf(result)).toBe(Object.getPrototypeOf(error))
      expect(String(result)).toBe(String(error))
      expect(result.stack).toBe(error.stack)
      expect(result).not.toHaveProperty('cause')
      // A new own property would be printed with the error
      expect(Object.keys(result)).not.toContain('message')
      if (!Object.keys(error).includes('name')) {
        expect(Object.keys(result)).not.toContain('name')
      }
    },
  )

  it.each([
    new Error('msg'),
    new AbortError('msg'),
    new TimeoutError('msg'),
    new WorkerError(WorkerErrorType.closed, 'msg'),
  ])('the cause of %s crosses with its own properties', (error: TestError) => {
    const cause: TestError = new RangeError('the reason', { cause: 'text' })
    cause.code = 5
    error.cause = cause
    // The cause has a field of its own. In props, JSON would lose its message
    expect(serializeError(error).props).not.toHaveProperty('cause')
    const result = sendThrown(error)
    expect(result.cause).toBeInstanceOf(Error)
    expect(result.cause).toMatchObject({
      name: 'RangeError',
      message: 'the reason',
      code: 5,
      cause: 'text',
    })
  })

  it('the errors of an AggregateError cross with their causes and own properties', () => {
    const cause = new Error('the reason of both')
    const errorFirst: TestError = new RangeError('first', { cause })
    errorFirst.code = 5
    const errorSecond = new Error('second', { cause })
    const result = sendThrown(
      new AggregateError([errorFirst, errorSecond, 'text', null], 'msg'),
    )
    expect(result).toBeInstanceOf(AggregateError)
    expect(result.message).toBe('msg')
    expect(result.errors).toHaveLength(4)
    expect(result.errors).toMatchObject([
      {
        name: 'RangeError',
        message: 'first',
        code: 5,
        cause: { message: 'the reason of both' },
      },
      {
        name: 'Error',
        message: 'second',
        cause: { message: 'the reason of both' },
      },
      'text',
      null,
    ])
  })

  it('an error can lead back to itself, by its cause or by the errors of its cause', () => {
    const error: TestError = new Error('msg')
    for (const cause of [
      new Error('the reason', { cause: error }),
      new AggregateError([error], 'the reason'),
    ]) {
      error.cause = cause
      const result = sendThrown(error)
      expect(result.message).toBe('msg')
      expect(result.cause).toMatchObject({ message: 'the reason' })
    }
  })

  it('a property that a structured clone cannot take is left out', () => {
    const result = sendThrown(
      createError('msg', { code: 5, callback: () => {} }),
    )
    expect(result).toBeInstanceOf(Error)
    expect(result.message).toBe('msg')
    expect(result.code).toBe(5)
    expect(result).not.toHaveProperty('callback')
  })

  it('an error with a cause that a structured clone cannot take is built from its props', () => {
    function cause() {}
    const error: TestError = new Error('msg', { cause })
    error.code = 5
    const result = sendThrown(error)
    expect(result).toBeInstanceOf(Error)
    expect(result.message).toBe('msg')
    expect(result.code).toBe(5)
    expect(result.stack).toBe(error.stack)
    // Like a thrown value that the clone cannot take
    expect(result.cause).toBe(String(cause))
  })

  it('a thrown value that is no error crosses as it is, or as its text if a structured clone cannot take it', () => {
    function thrown() {}
    expect(sendThrown({ a: 1 })).toEqual({ a: 1 })
    expect(sendThrown(thrown)).toBe(String(thrown))
  })
})
