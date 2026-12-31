import { describe, it, expect } from 'vitest'
import { ClockTimeMock } from '../clock-time'
import { ClockDateMock } from './ClockDateMock'

describe('ClockDateMock', () => {
  it('base', () => {
    // Without the option clockTime, value() changes only by setValue()
    const clockDateMock = new ClockDateMock()
    expect(clockDateMock.value()).toBe(0)
    clockDateMock.setValue(1000)
    expect(clockDateMock.value()).toBe(1000)
    // Each result of valueUnique() is greater than value() and than the result before it
    expect(clockDateMock.valueUnique()).toBe(1001)
    expect(clockDateMock.valueUnique()).toBe(1002)
    expect(clockDateMock.value()).toBe(1000)
  })

  it('advances with the time of the option clockTime', () => {
    const clockTimeMock = new ClockTimeMock()
    const clockDateMock = new ClockDateMock({ clockTime: clockTimeMock })
    expect(clockDateMock.value()).toBe(0)
    // The date advances with clockTimeMock
    clockTimeMock.addValue(100)
    expect(clockDateMock.value()).toBe(100)
    // The date goes on from the one that setValue() sets
    clockDateMock.setValue(1000)
    expect(clockDateMock.value()).toBe(1000)
    clockTimeMock.addValue(50)
    expect(clockDateMock.value()).toBe(1050)
    expect(clockDateMock.valueUnique()).toBe(1051)
  })

  it('gives exactly the date that setValue() has set, also at a time with a fraction', () => {
    const clockTimeMock = new ClockTimeMock()
    const clockDateMock = new ClockDateMock({ clockTime: clockTimeMock })
    clockTimeMock.setValue(24.1)
    clockDateMock.setValue(1000)
    // 1000 + 24.1 - 24.1 is 999.9999999999999
    expect(clockDateMock.value()).toBe(1000)
  })

  it('advances by whole milliseconds, also if the time has a fraction', () => {
    const clockTimeMock = new ClockTimeMock()
    const clockDateMock = new ClockDateMock({ clockTime: clockTimeMock })

    function test(date: number, duration: number, expected: number) {
      clockDateMock.setValue(date)
      clockTimeMock.addValue(duration)
      expect(clockDateMock.value()).toBe(expected)
      expect(clockDateMock.valueUnique()).toBe(expected + 1)
    }

    test(0, 0.9, 0)
    test(10, 1.9, 11)
    clockTimeMock.setValue(24.1)
    // 124.1 - 24.1 is 99.99999999999999
    test(100, 100, 200)
    // 1_700_000_000_000 + 0.9999 is 1_700_000_000_001
    test(1_700_000_000_000, 0.9999, 1_700_000_000_000)
  })

  it('errors', () => {
    const clockDateMock = new ClockDateMock()
    for (const date of [NaN, Infinity, -Infinity, 1000.5]) {
      expect(() => {
        clockDateMock.setValue(date)
      }).toThrow(
        new Error(
          `[ClockDateMock][setValue] date (${date}) should be an integer`,
        ),
      )
    }
  })
})
