import { describe, it, expect } from 'vitest'
import { repeatStrategyRetry } from './repeatStrategyRetry'
import { repeatStrategyInterval } from './repeatStrategyInterval'
import { mergeRepeatStrategies } from './mergeRepeatStrategies'
import { getExecutionTimes } from './-test/getExecutionTimes'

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

  it('repeats a failed execution by its delays, and decides nothing after a success', async () => {
    // A success ends the run that the retry alone repeats
    expect(
      await getExecutionTimes(
        [false, true, false],
        repeatStrategyRetry({ delays: [10] }),
      ),
    ).toEqual([0, 10])
    // A retry waits the delay of its number, and the last delay serves the retries after the list
    expect(
      await getExecutionTimes(
        [false, false, false, true],
        repeatStrategyRetry({ delays: [10, 20] }),
      ),
    ).toEqual([0, 10, 30, 50])
    expect(
      await getExecutionTimes(
        [false, false, false, false, true],
        repeatStrategyRetry({ delays: { min: 10, max: 30, mult: 2 } }),
      ),
    ).toEqual([0, 10, 30, 60, 90])
    // Without delays, a failed execution repeats after a timer of 0 ms
    expect(
      await getExecutionTimes(
        [false, false, true],
        repeatStrategyRetry({ delays: null }),
      ),
    ).toEqual([0, 0, 0])
    expect(
      await getExecutionTimes(
        [false, false, true],
        repeatStrategyRetry({ delays: [] }),
      ),
    ).toEqual([0, 0, 0])
  })

  it('maxRetries and maxTotalTime end the retries without a stop, and count anew after a success', async () => {
    // The interval decides once the retries run out
    expect(
      await getExecutionTimes(
        [false, false, false, true, false, false],
        mergeRepeatStrategies(
          repeatStrategyRetry({ maxRetries: 1, delays: [10] }),
          repeatStrategyInterval({ interval: 1000 }),
        ),
      ),
    ).toEqual([0, 10, 1010, 2010, 3010, 3020])
    // No retry starts later than maxTotalTime after the start of the first failed execution after a success
    expect(
      await getExecutionTimes(
        [false, false, false, true, false, false, false],
        mergeRepeatStrategies(
          repeatStrategyRetry({ maxTotalTime: 25, delays: [10] }),
          repeatStrategyInterval({ interval: 1000 }),
        ),
      ),
    ).toEqual([0, 10, 20, 1020, 2020, 2030, 2040])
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
