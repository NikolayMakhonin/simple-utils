import { type IClockTime, ClockTimeMock } from '../clock-time'
import type { IClockDate } from './contracts'

export type ClockDateMockOptions = {
  /** The clock whose time advances value(). Default: none, so value() changes only by setValue() */
  clockTime?: null | IClockTime
}

/**
 * A clock of dates for tests. value() starts at 0. setValue() sets it, and the time of the option clockTime advances
 * it by whole milliseconds, so it is an integer, like Date.now(). Nothing else changes it, so without clockTime it
 * stands still
 */
export class ClockDateMock implements IClockDate {
  readonly #clockTime: IClockTime
  #dateSet = 0
  #timeSet: number
  #dateUnique = 0

  constructor(options?: null | ClockDateMockOptions) {
    this.#clockTime = options?.clockTime ?? new ClockTimeMock()
    this.#timeSet = this.#clockTime.value()
  }

  /** Throws if `date` is not an integer */
  setValue(date: number): void {
    if (!Number.isInteger(date)) {
      throw new Error(
        `[ClockDateMock][setValue] date (${date}) should be an integer`,
      )
    }
    this.#dateSet = date
    this.#timeSet = this.#clockTime.value()
  }

  value(): number {
    const timePassed = this.#clockTime.value() - this.#timeSet
    // The difference of two times with a fraction is rounded: 124.1 - 24.1 is 99.99999999999999. Without the nanosecond,
    // Math.floor would make 99 of it
    return this.#dateSet + Math.floor(timePassed + NANOSECOND)
  }

  valueUnique(): number {
    const next = Math.max(this.#dateUnique, this.value()) + 1
    this.#dateUnique = next
    return next
  }
}

// The finest real clock, performance.now() of Node.js, gives whole nanoseconds. So a time that lies less than one below
// a whole millisecond can only come from a rounding error
/** A nanosecond in milliseconds */
const NANOSECOND = 1e-6
