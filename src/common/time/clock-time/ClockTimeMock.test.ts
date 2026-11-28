import { describe, it, expect } from 'vitest'
import { EMPTY_FUNC } from 'src/common/constants'
import { ClockTimeMock } from './ClockTimeMock'
import { TIMEOUT_MAXIMUM } from './contracts'

describe('ClockTimeMock', () => {
  it('a timeout below 0 runs the timer at the current time', () => {
    const clockTimeMock = new ClockTimeMock()
    clockTimeMock.addValue(10)
    const times: number[] = []
    clockTimeMock.setTimeout(() => {
      times.push(clockTimeMock.value())
    }, -5)
    clockTimeMock.addValue(0)
    expect(times).toEqual([11])
    expect(clockTimeMock.value()).toBe(11)
  })

  it('a timeout of TIMEOUT_MAXIMUM runs the timer after that time', () => {
    const clockTimeMock = new ClockTimeMock()
    let hasRun = false
    clockTimeMock.setTimeout(() => {
      hasRun = true
    }, TIMEOUT_MAXIMUM)
    clockTimeMock.addValue(TIMEOUT_MAXIMUM - 1)
    expect(hasRun).toBe(false)
    clockTimeMock.addValue(1)
    expect(hasRun).toBe(true)
  })

  it('errors', () => {
    const clockTimeMock = new ClockTimeMock()
    let hasRun = false
    clockTimeMock.setTimeout(() => {
      hasRun = true
    }, 5)
    expect(() => clockTimeMock.setValue(0)).toThrow(
      /time \(0\) should be >= value\(\) \(1\)/,
    )
    expect(() => clockTimeMock.addValue(NaN)).toThrow(
      /time \(NaN\) should be >= value\(\) \(1\)/,
    )
    expect(() => clockTimeMock.setTimeout(EMPTY_FUNC, NaN)).toThrow(RangeError)
    expect(() => clockTimeMock.setTimeout(EMPTY_FUNC, Infinity)).toThrow(
      RangeError,
    )
    expect(() =>
      clockTimeMock.setTimeout(EMPTY_FUNC, TIMEOUT_MAXIMUM + 1),
    ).toThrow(/timeout \(2147483648\) should be <= 2147483647/)
    // A rejected time or timeout runs no timer, adds none, and leaves value()
    expect(hasRun).toBe(false)
    expect(clockTimeMock.queueSize).toBe(1)
    expect(clockTimeMock.value()).toBe(1)
  })
})
