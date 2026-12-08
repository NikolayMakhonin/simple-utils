import { describe, it, expect } from 'vitest'
import { promiseRejected, rejectAsResolve } from './rejectAsResolve'

describe('rejectAsResolve', () => {
  async function test(reason: unknown) {
    await expect(
      new Promise(resolve => {
        rejectAsResolve(resolve, reason)
      }),
    ).rejects.toBe(reason)
  }

  it('base', async () => {
    await test(undefined)
    await test(null)
    await test('reason')
    await test(new Error('reason'))
  })
})

describe('promiseRejected', () => {
  async function test(reason: unknown) {
    await expect(promiseRejected(reason)).rejects.toBe(reason)
  }

  it('base', async () => {
    await test(undefined)
    await test(null)
    await test('reason')
    await test(new Error('reason'))
  })
})
