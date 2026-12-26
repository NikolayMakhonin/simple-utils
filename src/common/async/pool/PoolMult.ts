import type { PromiseOrValue } from 'src/common/types/common'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { checkPoolCount } from './checkPoolCount'
import { limitPoolRelease } from './limitPoolRelease'
import { type IPool } from './Pool'
import { PoolWrapper } from './PoolWrapper'

/** Like the given pool, but each slot of it is several slots of that pool. The parameter `multiplier` says how many */
export class PoolMult extends PoolWrapper {
  readonly #multiplier: number

  constructor(pool: IPool, multiplier: number) {
    super(pool)
    if (!Number.isInteger(multiplier) || multiplier <= 0) {
      throw new Error(
        `[PoolMult][constructor] multiplier (${multiplier}) should be an integer > 0`,
      )
    }
    this.#multiplier = multiplier
  }

  override get heldCountMax(): number {
    return Math.floor(this._pool.heldCountMax / this.#multiplier)
  }

  /** Counts also a slot of which only a part is held, so it is 0 only if the given pool is empty */
  override get heldCount(): number {
    return Math.ceil(this._pool.heldCount / this.#multiplier)
  }

  override get holdAvailable(): number {
    return Math.floor(this._pool.holdAvailable / this.#multiplier)
  }

  override get releaseAvailable(): number {
    return Math.floor(this._pool.releaseAvailable / this.#multiplier)
  }

  override canHold(count: number): boolean {
    checkPoolCount(count, '[PoolMult][canHold]')
    return this._pool.canHold(count * this.#multiplier)
  }

  override hold(count: number): boolean {
    checkPoolCount(count, '[PoolMult][hold]')
    return this._pool.hold(count * this.#multiplier)
  }

  override release(
    count: number,
    dontThrow?: null | boolean,
  ): PromiseOrValue<number> {
    const released = limitPoolRelease(
      count,
      this.releaseAvailable,
      dontThrow,
      '[PoolMult][release]',
    )
    // A pool that gives slots back with a delay, such as TimeLimitPool, would wait also for a release of no slots
    const promise =
      released > 0
        ? this._pool.release(released * this.#multiplier, dontThrow)
        : null
    return isPromiseLike(promise) ? promise.then(() => released) : released
  }
}
