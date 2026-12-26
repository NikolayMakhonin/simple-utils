import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { PromiseOrValue } from 'src/common/types/common'
import { type IPool } from './Pool'
import { Pools } from './Pools'
import { PoolWrapper } from './PoolWrapper'

/**
 * Like the given pool, but the held slots of its dependencies, which are pools too, count as held here as well. So its
 * callers get only the slots that the dependencies leave free. The dependencies do not know of it, so their callers
 * never wait for it. This suits work that has to give way to the work of the dependencies. The methods hold and release
 * change the given pool alone
 */
export class DependentPool extends PoolWrapper {
  readonly #dependencies: IPool[]
  /** Serves only the method tick */
  readonly #allPools: Pools

  constructor(pool: IPool, ...dependencies: IPool[]) {
    super(pool)
    this.#dependencies = dependencies
    this.#allPools = new Pools(pool, ...dependencies)
  }

  override get heldCount(): number {
    return this._pool.heldCount + sumHeldCounts(this.#dependencies)
  }

  override get holdAvailable(): number {
    const heldCount = sumHeldCounts(this.#dependencies)
    return Math.max(0, this._pool.holdAvailable - heldCount)
  }

  override canHold(count: number): boolean {
    return (
      this._pool.canHold(count) &&
      (count <= this.holdAvailable || sumHeldCounts(this.#dependencies) === 0)
    )
  }

  override hold(count: number): boolean {
    return this.canHold(count) && this._pool.hold(count)
  }

  override tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void> {
    return this.#allPools.tick(abortSignal)
  }
}

function sumHeldCounts(pools: IPool[]): number {
  let sum = 0
  for (let i = 0, len = pools.length; i < len; i++) {
    sum += pools[i].heldCount
  }
  return sum
}
