import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { TIMEOUT_MAXIMUM } from 'src/common/time/clock-time'

describe('delayOnErrorCall', () => {
  // The module keeps the time and the promise of its delay for its whole life.
  // Each test imports it anew, so that no test sees the state of another
  let delayOnError: typeof import('./delayOnError')

  beforeEach(async () => {
    vi.resetModules()
    delayOnError = await import('./delayOnError')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('waits the time of the environment variable DELAY_ON_ERROR', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('DELAY_ON_ERROR', '10')
    const promise = delayOnError.delayOnErrorCall()
    expect(promise).toBeInstanceOf(Promise)
    await promise
  })

  it('reads the whole text of DELAY_ON_ERROR as a number', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('DELAY_ON_ERROR', '1e1')
    await delayOnError.delayOnErrorCall()
    expect(log).toHaveBeenCalledWith(
      '[test][delayOnError] Delay on error: 10 ms',
    )
  })

  it('logs a DELAY_ON_ERROR that is not a number and starts no delay', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('DELAY_ON_ERROR', '30s')
    expect(delayOnError.delayOnErrorCall()).toBe(undefined)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('logs a time above TIMEOUT_MAXIMUM without a throw', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('DELAY_ON_ERROR', String(TIMEOUT_MAXIMUM + 1))
    expect(delayOnError.delayOnErrorCall()).toBe(undefined)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('starts no delay for a time of 0 or less', () => {
    vi.stubEnv('DELAY_ON_ERROR', '-5')
    expect(delayOnError.delayOnErrorCall()).toBe(undefined)
  })

  it('delayOnErrorSet(0) turns the delay of DELAY_ON_ERROR off', () => {
    vi.stubEnv('DELAY_ON_ERROR', '10')
    delayOnError.delayOnErrorSet(0)
    expect(delayOnError.delayOnErrorCall()).toBe(undefined)
  })
})
