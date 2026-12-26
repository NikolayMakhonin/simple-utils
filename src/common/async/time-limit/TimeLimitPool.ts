import { type IClock } from 'src/common/time/clock'
import { TIMEOUT_MAXIMUM } from 'src/common/time/clock-time'
import { delay } from 'src/common/async/wait/delay'
import { PoolWrapper } from 'src/common/async/pool/PoolWrapper'
import { type IPool } from 'src/common/async/pool/Pool'
import { limitPoolRelease } from 'src/common/async/pool/limitPoolRelease'

export interface ITimeLimitPool extends IPool {
  /** Milliseconds from a release until the released slots are free again */
  readonly time: number
}

export type TimeLimitPoolOptions = {
  /** The pool whose slots are held and released */
  pool: IPool
  /**
   * Milliseconds from a release until the released slots are free again, from 0 to TIMEOUT_MAXIMUM. The constructor
   * throws for any other time
   */
  time: number
  /** Default: clockReal */
  clock?: null | IClock
}

/**
 * Like the given pool, but a released slot stays held for `time` milliseconds more. So at least `time` passes between
 * the end of an operation and the start of the next one in the same slot. This limits how often operations start.
 * The method release returns a promise that resolves when the slots are free again. For a count for which release of
 * IPool has to throw, the promise rejects at once
 */
export class TimeLimitPool extends PoolWrapper implements ITimeLimitPool {
  readonly #time: number
  /** If it is missing, delay takes clockReal */
  readonly #clock: null | undefined | IClock
  /** How many slots are released already, but are still held in the given pool until their time has passed */
  #releasingCount = 0

  constructor({ pool, time, clock }: TimeLimitPoolOptions) {
    super(pool)
    // The negated comparison also rejects NaN
    if (!(time >= 0 && time <= TIMEOUT_MAXIMUM)) {
      throw new Error(
        `[TimeLimitPool][constructor] time (${time}) should be from 0 to ${TIMEOUT_MAXIMUM}`,
      )
    }
    this.#time = time
    this.#clock = clock
  }

  get time(): number {
    return this.#time
  }

  override get releaseAvailable(): number {
    return this._pool.releaseAvailable - this.#releasingCount
  }

  override async release(
    count: number,
    dontThrow?: null | boolean,
  ): Promise<number> {
    const releaseCount = limitPoolRelease(
      count,
      this.releaseAvailable,
      dontThrow,
      '[TimeLimitPool][release]',
    )
    // Without slots to give back, there is nothing to wait for
    if (releaseCount === 0) {
      return 0
    }
    this.#releasingCount += releaseCount
    await delay(this.#time, null, this.#clock)
    this.#releasingCount -= releaseCount
    return await this._pool.release(releaseCount, dontThrow)
  }
}
