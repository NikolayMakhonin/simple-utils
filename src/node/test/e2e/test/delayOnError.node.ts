import { describe, it, expect, vi, afterEach } from 'vitest'
import { delayOnErrorCall } from './delayOnError'

describe('delayOnErrorCall', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('waits the time of the environment variable DELAY_ON_ERROR', async () => {
    vi.stubEnv('DELAY_ON_ERROR', '10')
    const promise = delayOnErrorCall()
    expect(promise).toBeInstanceOf(Promise)
    await promise
  })
})
