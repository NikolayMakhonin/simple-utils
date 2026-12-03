import { describe, it, expect } from 'vitest'
import { repeatStrategyRetry } from './repeatStrategyRetry'

describe('repeatStrategyRetry', () => {
  it('base', () => {
    expect(() =>
      repeatStrategyRetry({
        maxRetries: 0,
        maxTotalTime: 0,
        jitter: 1,
        delays: null,
      }),
    ).not.toThrow()
    expect(() =>
      repeatStrategyRetry({ maxTotalTime: Infinity, delays: null }),
    ).not.toThrow()
  })

  it('errors', () => {
    expect(() =>
      repeatStrategyRetry({ maxRetries: NaN, delays: null }),
    ).toThrow(
      '[repeatStrategyRetry] maxRetries (NaN) should be an integer >= 0',
    )
    expect(() => repeatStrategyRetry({ maxRetries: -1, delays: null })).toThrow(
      'maxRetries (-1)',
    )
    expect(() =>
      repeatStrategyRetry({ maxRetries: 1.5, delays: null }),
    ).toThrow('maxRetries (1.5)')
    expect(() =>
      repeatStrategyRetry({ maxTotalTime: NaN, delays: null }),
    ).toThrow('[repeatStrategyRetry] maxTotalTime (NaN) should be >= 0')
    expect(() =>
      repeatStrategyRetry({ maxTotalTime: -1, delays: null }),
    ).toThrow('maxTotalTime (-1)')
    expect(() => repeatStrategyRetry({ jitter: 0.5, delays: null })).toThrow(
      '[repeatStrategyRetry] jitter (0.5) should be a finite number >= 1',
    )
    expect(() => repeatStrategyRetry({ jitter: -2, delays: null })).toThrow(
      'jitter (-2)',
    )
    expect(() => repeatStrategyRetry({ jitter: NaN, delays: null })).toThrow(
      'jitter (NaN)',
    )
    expect(() =>
      repeatStrategyRetry({ jitter: Infinity, delays: null }),
    ).toThrow('jitter (Infinity)')
  })
})
