export interface IClockTime<Handle = any> {
  /** Milliseconds elapsed since an arbitrary moment, like performance.now() */
  value(): number
  /** Like value(), but greater by at least 1 than value() and than the previous result */
  valueUnique(): number
  /**
   * Like setTimeout(), but throws a RangeError for NaN
   * and for a timeout above TIMEOUT_MAXIMUM, which setTimeout() of browsers and Node.js does not wait for
   */
  setTimeout(handler: () => void, timeout: number): Handle
  clearTimeout(handle: Handle): void
}

/** The largest timeout of IClockTime.setTimeout(), about 24.8 days. setTimeout() of browsers and Node.js does not wait longer */
export const TIMEOUT_MAXIMUM = 2147483647
