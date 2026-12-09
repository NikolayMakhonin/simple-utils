import { describe, expect, it } from 'vitest'
import { promiseLikeToPromise } from './promiseLikeToPromise'

describe('promiseLikeToPromise', () => {
  function test(value: unknown) {
    expect(promiseLikeToPromise(value)).toBe(value)
  }

  it('base', () => {
    test(Promise.resolve(1))
    test(undefined)
    test(null)
    test(0)
    test('text')
    test({})
    test({ then: 1 })
  })

  it('an object with a then method becomes a promise that calls its then at once and settles as it does', async () => {
    let thenCalls = 0
    const resolved = promiseLikeToPromise({
      then(onFulfilled: (value: number) => void) {
        thenCalls++
        onFulfilled(2)
      },
    })
    expect(thenCalls).toBe(1)
    expect(resolved).toBeInstanceOf(Promise)
    await expect(resolved).resolves.toBe(2)

    const error = new Error('rejected')
    await expect(
      promiseLikeToPromise({
        then(_onFulfilled: unknown, onRejected: (reason: unknown) => void) {
          onRejected(error)
        },
      }),
    ).rejects.toBe(error)
    await expect(
      promiseLikeToPromise({
        then() {
          throw error
        },
      }),
    ).rejects.toBe(error)
  })
})
