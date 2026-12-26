import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { PromiseOrValue } from 'src/common/types/common'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { promiseToAbortable } from 'src/common/async/abort/promiseToAbortable'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import {
  type IPriorityQueue,
  PriorityQueue,
} from 'src/common/async/priority-queue'
import { limitPoolRelease } from './limitPoolRelease'
import { type IPool } from './Pool'

/**
 * Several pools as one. A slot of it is a slot of each of these pools, so it holds slots of all of them, or of none. A
 * count can also be a list with a count for each pool.
 * The pools must not share slots with each other. If they do, hold can throw after it has held a part of the slots
 */
export class Pools implements IPool {
  readonly #pools: IPool[]
  readonly #priorityQueue: IPriorityQueue = new PriorityQueue()
  #tickPromise: ManualPromise | null = null
  /**
   * Tells for each pool whether its present tick has a callback of this object already. One callback serves all calls
   * of the method tick. A callback cannot be taken off a promise. So if each call added its own, the tick of a pool
   * that stays busy would collect them until this pool releases
   */
  readonly #isSubscribed: boolean[] = []

  constructor(...pools: IPool[]) {
    if (pools.length === 0) {
      throw new Error('[Pools][constructor] pools should not be empty')
    }
    this.#pools = pools
  }

  get priorityQueue(): IPriorityQueue {
    return this.#priorityQueue
  }

  get heldCountMax(): number {
    return poolsMin(this.#pools, 'heldCountMax')
  }

  /** The largest heldCount of the pools, so it is 0 only if all of them are empty */
  get heldCount(): number {
    let max = 0
    for (let i = 0, len = this.#pools.length; i < len; i++) {
      max = Math.max(max, this.#pools[i].heldCount)
    }
    return max
  }

  get holdAvailable(): number {
    return poolsMin(this.#pools, 'holdAvailable')
  }

  get releaseAvailable(): number {
    return poolsMin(this.#pools, 'releaseAvailable')
  }

  canHold(count: number | number[]): boolean {
    return poolsCanHold(this.#pools, count)
  }

  hold(count: number | number[]): boolean {
    return poolsHold(this.#pools, count)
  }

  release(count: number, dontThrow?: null | boolean): PromiseOrValue<number>
  release(count: number[], dontThrow?: null | boolean): PromiseOrValue<number[]>
  release(
    count: number | number[],
    dontThrow?: null | boolean,
  ): PromiseOrValue<number | number[]> {
    return poolsRelease(this.#pools, count, dontThrow)
  }

  tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void> {
    if (this.heldCount === 0) {
      return undefined
    }
    for (let i = 0, len = this.#pools.length; i < len; i++) {
      if (!this.#isSubscribed[i]) {
        this.#subscribe(i)
      }
    }
    // The callback of #subscribe runs a moment after the release. A call in between still gets the promise that this
    // release resolves, so its wait ends at once, and its caller tries to hold and waits again
    this.#tickPromise ??= new ManualPromise()
    return promiseToAbortable(abortSignal, this.#tickPromise.promise)
  }

  /** Lets the next release of the pool with this index end the present tick */
  #subscribe(index: number): void {
    // Without a signal, because a tick with a signal stays subscribed to it until this pool releases
    const tick = this.#pools[index].tick()
    if (tick) {
      this.#isSubscribed[index] = true
      tick.then(
        () => {
          this.#isSubscribed[index] = false
          this.#tickPromise?.resolve()
          this.#tickPromise = null
        },
        (error: unknown) => {
          this.#isSubscribed[index] = false
          this.#tickPromise?.reject(error)
          this.#tickPromise = null
        },
      )
    }
  }
}

/** The smallest of the numbers that the pools have under this name. An empty list has no limit and gives Infinity */
function poolsMin(
  pools: IPool[],
  name: 'heldCountMax' | 'holdAvailable' | 'releaseAvailable',
): number {
  let min = Infinity
  for (let i = 0, len = pools.length; i < len; i++) {
    min = Math.min(min, pools[i][name])
  }
  return min
}

/** Tells whether each pool can hold count slots. If count is a list, it has a count for each pool */
export function poolsCanHold(
  pools: IPool[],
  count: number | number[],
): boolean {
  const len = pools.length
  if (typeof count !== 'number' && count.length !== len) {
    throw new Error(
      `[poolsCanHold] count.length (${count.length}) !== pools.length (${len})`,
    )
  }
  for (let i = 0; i < len; i++) {
    if (!pools[i].canHold(typeof count === 'number' ? count : count[i])) {
      return false
    }
  }
  return true
}

/**
 * Holds count slots of each pool and gives true, or holds none and gives false. If count is a list, it has a count for
 * each pool. As in the class Pools, the pools must not share slots with each other
 */
export function poolsHold(pools: IPool[], count: number | number[]): boolean {
  if (!poolsCanHold(pools, count)) {
    return false
  }
  for (let i = 0, len = pools.length; i < len; i++) {
    if (!pools[i].hold(typeof count === 'number' ? count : count[i])) {
      throw new Error('[poolsHold] hold failed after canHold succeeded')
    }
  }
  return true
}

/**
 * Gives back count slots of each pool, as the method release of IPool does. If count is a list, it has a count for each
 * pool, and the result is the list of the released counts. If the count is wrong for one of the pools, the function
 * throws before any pool gives back a slot. As in the class Pools, the pools must not share slots with each other
 */
export function poolsRelease(
  pools: IPool[],
  count: number,
  dontThrow?: null | boolean,
): PromiseOrValue<number>
export function poolsRelease(
  pools: IPool[],
  count: number[],
  dontThrow?: null | boolean,
): PromiseOrValue<number[]>
export function poolsRelease(
  pools: IPool[],
  count: number | number[],
  dontThrow?: null | boolean,
): PromiseOrValue<number | number[]>
export function poolsRelease(
  pools: IPool[],
  count: number | number[],
  dontThrow?: null | boolean,
): PromiseOrValue<number | number[]> {
  // All counts are checked before the first release, so an error leaves every pool as it was
  let released: number | number[]
  if (typeof count === 'number') {
    released = limitPoolRelease(
      count,
      poolsMin(pools, 'releaseAvailable'),
      dontThrow,
      '[poolsRelease]',
    )
  } else {
    if (count.length !== pools.length) {
      throw new Error(
        `[poolsRelease] count.length (${count.length}) !== pools.length (${pools.length})`,
      )
    }
    released = count.map((o, i) =>
      limitPoolRelease(
        o,
        pools[i].releaseAvailable,
        dontThrow,
        '[poolsRelease]',
        i,
      ),
    )
  }

  let promises: Promise<number>[] | null = null
  for (let i = 0, len = pools.length; i < len; i++) {
    const poolCount = typeof released === 'number' ? released : released[i]
    // A pool that gives slots back with a delay, such as TimeLimitPool, would wait also for a release of no slots
    if (poolCount > 0) {
      const promise = pools[i].release(poolCount, dontThrow)
      if (isPromiseLike(promise)) {
        promises ??= []
        promises.push(promise)
      }
    }
  }
  return promises ? Promise.all(promises).then(() => released) : released
}

/**
 * Does what the method tick of Pools does, for a single wait. For repeated waits, keep one object of Pools, because
 * each call of this function leaves a callback on the tick of every busy pool, until that pool releases
 */
export function poolsTick(
  pools: IPool[],
  abortSignal?: null | IAbortSignalFast,
): PromiseOrValue<void> {
  return pools.length > 0 ? new Pools(...pools).tick(abortSignal) : undefined
}
