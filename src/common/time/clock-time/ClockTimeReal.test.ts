import { describe, it, expect } from 'vitest'
import { EMPTY_FUNC } from 'src/common/constants'
import { delay } from 'src/common/async/wait/delay'
import { clockTimeReal } from './ClockTimeReal'
import { TIMEOUT_MAXIMUM } from './contracts'

describe('ClockTimeReal', () => {
  it('a timeout of TIMEOUT_MAXIMUM does not run the timer at once', async () => {
    let hasRun = false
    const handle = clockTimeReal.setTimeout(() => {
      hasRun = true
    }, TIMEOUT_MAXIMUM)
    await delay(50)
    clockTimeReal.clearTimeout(handle)
    expect(hasRun).toBe(false)
  })

  it('errors', () => {
    expect(() => clockTimeReal.setTimeout(EMPTY_FUNC, NaN)).toThrow(RangeError)
    expect(() => clockTimeReal.setTimeout(EMPTY_FUNC, Infinity)).toThrow(
      RangeError,
    )
    expect(() =>
      clockTimeReal.setTimeout(EMPTY_FUNC, TIMEOUT_MAXIMUM + 1),
    ).toThrow(/timeout \(2147483648\) should be <= 2147483647/)
  })
})
