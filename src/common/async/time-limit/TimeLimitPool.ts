import { type IClock, clockReal } from 'src/common/time/clock'
import { TIMEOUT_MAXIMUM } from 'src/common/time/clock-time'
import { delay } from 'src/common/async/wait/delay'
import { PoolWrapper } from 'src/common/async/pool/PoolWrapper'
import { type IPool } from 'src/common/async/pool/Pool'
import { checkPoolCount } from 'src/common/async/pool/checkPoolCount'

export interface ITimeLimitPool extends IPool {
  readonly time: number
}

export type TimeLimitPoolOptions = {
  pool: IPool
  /**
   * Milliseconds from a release until its slot returns to pool, from 0 to TIMEOUT_MAXIMUM.
   * The constructor throws for any other time
   */
  time: number
  clock?: null | IClock
}

/**
 * Like its pool, but returns a released slot to it only time milliseconds after the release,
 * so that an operation can start in a slot no sooner than that after the previous one ended
 */
export class TimeLimitPool extends PoolWrapper implements ITimeLimitPool {
  private readonly _time: number
  private readonly _clock: IClock

  constructor({ pool, time, clock }: TimeLimitPoolOptions) {
    super(pool)
    if (!(time >= 0 && time <= TIMEOUT_MAXIMUM)) {
      throw new Error(
        `[TimeLimitPool][constructor] time (${time}) should be from 0 to ${TIMEOUT_MAXIMUM}`,
      )
    }
    this._time = time
    this._clock = clock ?? clockReal
  }

  get time(): number {
    return this._time
  }

  override async release(
    count: number,
    dontThrow?: null | boolean,
  ): Promise<number> {
    checkPoolCount(count, '[TimeLimitPool][release]')
    await delay(this._time, null, this._clock)
    return await this._pool.release(count, dontThrow)
  }
}
