import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { PromiseOrValue } from 'src/common/types/common'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { promiseFinally } from 'src/common/async/promise/promiseFinally'
import { WeakOrMapFull } from 'src/common/object/weak-or/WeakOrMapFull'
import { type IPool, Pool } from './Pool'
import { PoolMult } from './PoolMult'
import { Pools } from './Pools'
import { PoolWrapper } from './PoolWrapper'

/**
 * A pool for each key. A slot of such a pool counts for the limit of its key and for the limit of all keys together.
 * The map itself is a pool too, and its one slot is all keys at once. It can be held only while no key holds slots, and
 * while it is held, no key can hold any. A wait for this slot does not stop the calls for single keys, so it can last
 * long while the keys are in use
 */
export interface IPoolMap<Key> extends IPool {
  get(key: Key): IPool
}

export type PoolMapOptions<Key> = {
  /** Limits all keys together. Each slot of a key is also a slot of this pool */
  commonPool: IPool
  /**
   * Creates the pool that limits a single key, by default a pool with one slot. When a key holds no slots and nobody
   * refers to its pool, the map can drop this pool. The next get of the key then calls the function again
   */
  createKeyPool?: null | ((key: Key) => IPool)
}

export class PoolMap<Key> extends PoolWrapper implements IPoolMap<Key> {
  readonly #commonPool: IPool
  readonly #createKeyPool: (key: Key) => IPool
  /** Refers to the pools weakly, so that the map does not keep a pool for every key that it has ever had */
  readonly #pools = new WeakOrMapFull<Key, IPool>()
  /**
   * The pools whose keys hold slots. Without this reference, the garbage collector would drop such a pool with its held
   * slots, if the code that holds them has kept no reference to it, and the next get of the key would give a new pool
   */
  readonly #usedPools: KeyPool[] = []

  constructor({ commonPool, createKeyPool }: PoolMapOptions<Key>) {
    // One slot of the map is all slots of commonPool. A pool without slots holds for one caller at a time anyway, and
    // PoolMult takes no multiplier of 0
    super(
      commonPool.heldCountMax > 0
        ? new PoolMult(commonPool, commonPool.heldCountMax)
        : commonPool,
    )
    this.#commonPool = commonPool
    this.#createKeyPool = createKeyPool ?? createKeyPoolDefault
  }

  get(key: Key): IPool {
    let pool = this.#pools.get(key)
    if (!pool) {
      pool = new KeyPool(
        this.#commonPool,
        this.#createKeyPool(key),
        this.#usedPools,
      )
      this.#pools.set(key, pool)
    }
    return pool
  }
}

/** A slot of it is a slot of both given pools. It is in usedPools as long as slots of keyPool are held */
class KeyPool extends PoolWrapper {
  readonly #keyPool: IPool
  readonly #usedPools: KeyPool[]
  /**
   * The place of this pool in usedPools, or -1. A Set in place of the array would not need it, but a hold with its
   * release took 1.2 to 2.7 times as long with a Set in Node.js 22
   */
  #usedIndex = -1

  constructor(commonPool: IPool, keyPool: IPool, usedPools: KeyPool[]) {
    super(new Pools(commonPool, keyPool))
    this.#keyPool = keyPool
    this.#usedPools = usedPools
  }

  override hold(count: number): boolean {
    const isHeld = super.hold(count)
    this.#updateUsedPools()
    return isHeld
  }

  override release(
    count: number,
    dontThrow?: null | boolean,
  ): PromiseOrValue<number> {
    const released = super.release(count, dontThrow)
    this.#updateUsedPools()
    return isPromiseLike(released)
      ? promiseFinally(released, () => {
          this.#updateUsedPools()
        })
      : released
  }

  override tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void> {
    // While keyPool has no free slot, only a release of keyPool lets a caller hold. The tick of super would also end
    // with each release of another key. It would wake up for nothing the waiting calls of all keys without a free slot
    return this.#keyPool.canHold(1)
      ? super.tick(abortSignal)
      : this.#keyPool.tick(abortSignal)
  }

  #updateUsedPools(): void {
    const isUsed = this.#keyPool.heldCount > 0
    const index = this.#usedIndex
    if (isUsed && index < 0) {
      this.#usedIndex = this.#usedPools.push(this) - 1
    } else if (!isUsed && index >= 0) {
      // The last pool, which can also be this one, takes the place of this one
      const last = this.#usedPools[this.#usedPools.length - 1]
      this.#usedPools[index] = last
      last.#usedIndex = index
      this.#usedPools.pop()
      this.#usedIndex = -1
    }
  }
}

function createKeyPoolDefault(): IPool {
  return new Pool(1)
}
