import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import { EMPTY_FUNC } from 'src/common/constants'
import type {
  PromiseLikeOrValue,
  PromiseOrValue,
} from 'src/common/types/common'
import { checkPoolCount } from 'src/common/async/pool/checkPoolCount'
import { limitPoolRelease } from 'src/common/async/pool/limitPoolRelease'
import { type IPool, Pool, poolWait } from 'src/common/async/pool/Pool'
import { Pools } from 'src/common/async/pool/Pools'
import { type Priority } from 'src/common/async/priority/Priority'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { toPromise } from 'src/common/async/promise/toPromise'
import { throwErrors } from 'src/common/async/throwErrors'
import { checkRange } from './checkRange'
import { type IObjectPool } from './contracts'
import { callAll, checkCreated, splitBroken } from './helpers'
import { type IStackPool, StackPool } from './StackPool'

export type ObjectPoolArgs<TObject extends object> = {
  /** Each object in use holds a slot of it. Other code can hold slots of the same pool */
  pool: IPool
  /** Stores the free objects. The default is a new StackPool */
  availableObjects?: null | IStackPool<TObject>
  /** With true, the object pool keeps a list of the objects in use. With a set, it keeps the list in this set */
  heldObjects?: null | boolean | Set<TObject>
  /** Creates an object. Several calls of it can run at the same time, one for each missing object */
  create: () => PromiseLikeOrValue<TObject>
  /** Destroys an object that leaves the object pool. Several calls of it can run at the same time too */
  destroy?: null | ((obj: TObject) => PromiseLikeOrValue<void>)
  /**
   * Tells whether an object can no longer be used, such as a connection that has closed. The object pool asks it for each
   * object that comes back, and destroys a broken one in place of keeping it for the next caller. An object that breaks
   * while it is free stays among the free ones. Default: no object is broken
   */
  isBroken?: null | ((obj: TObject) => boolean)
}

/** An object pool that creates an object when a caller needs one and none is free, and keeps it for the next callers */
export class ObjectPool<
  TObject extends object,
> implements IObjectPool<TObject> {
  // The pool of the options and #ownPool as one, so each slot of it is a slot of both
  readonly #pool: IPool
  // Counts the slots of this object pool alone, because other code can also hold slots of the pool of the options. In
  // addition, an object holds a slot of it while allocate creates it or clear destroys it.
  // The method clear waits until no slot of it is held. So each object has to be stored or destroyed before its slot is
  // free
  readonly #ownPool: Pool
  readonly #availableObjects: IStackPool<TObject>
  readonly #heldObjects: Set<TObject> | null
  readonly #create: () => PromiseLikeOrValue<TObject>
  readonly #destroy:
    null | undefined | ((obj: TObject) => PromiseLikeOrValue<void>)
  readonly #isBroken: null | undefined | ((obj: TObject) => boolean)

  constructor({
    pool,
    availableObjects,
    heldObjects,
    create,
    destroy,
    isBroken,
  }: ObjectPoolArgs<TObject>) {
    this.#ownPool = new Pool(pool.heldCountMax)
    this.#pool = new Pools(pool, this.#ownPool)
    this.#availableObjects = availableObjects ?? new StackPool()
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- The value false has to give null too
    this.#heldObjects = heldObjects === true ? new Set() : heldObjects || null
    this.#create = create
    this.#destroy = destroy
    this.#isBroken = isBroken
  }

  get pool(): IPool {
    return this.#pool
  }

  get availableObjects(): readonly TObject[] {
    return this.#availableObjects.objects
  }

  get heldObjects(): ReadonlySet<TObject> | null {
    return this.#heldObjects
  }

  get(count: number): TObject[] {
    const objects = this.#availableObjects.get(count)
    if (this.#heldObjects) {
      for (let i = 0, len = objects.length; i < len; i++) {
        this.#heldObjects.add(objects[i])
      }
    }
    return objects
  }

  release(
    objects: readonly TObject[],
    start?: null | number,
    end?: null | number,
  ): PromiseOrValue<void> {
    const startIndex = start ?? 0
    const endIndex = end ?? objects.length
    checkRange(startIndex, endIndex, '[ObjectPool][release]')
    const count = limitPoolRelease(
      Math.max(0, Math.min(endIndex, objects.length) - startIndex),
      this.#pool.releaseAvailable,
      false,
      '[ObjectPool][release]',
    )
    const isBroken = this.#isBroken
    // It comes before any change, so an error of isBroken leaves the objects with their caller
    const split = isBroken
      ? splitBroken(objects, startIndex, startIndex + count, isBroken)
      : null
    if (this.#heldObjects) {
      for (let i = 0; i < count; i++) {
        this.#heldObjects.delete(objects[startIndex + i])
      }
    }
    return split
      ? this.#keepOrDestroy(split.usable, 0, split.usable.length, split.broken)
      : this.#keepOrDestroy(objects, startIndex, startIndex + count, null)
  }

  /**
   * Stores as many of the objects from start up to end as the object pool keeps, and frees their slots. Destroys the
   * others together with the broken ones, and frees the slots of all these objects after that
   */
  #keepOrDestroy(
    objects: readonly TObject[],
    start: number,
    end: number,
    broken: TObject[] | null,
  ): PromiseOrValue<void> {
    // There can be more objects than the object pool keeps, because an empty pool lets one caller hold more slots than
    // heldCountMax. The number of the free slots would be a wrong limit. A call of getWait holds its slots a moment before
    // it takes the objects for them, and in between, these objects are still free ones
    const keptCount = Math.min(
      end - start,
      Math.max(0, this.#ownPool.heldCountMax - this.#availableObjects.size),
    )
    const keptEnd = start + keptCount
    this.#availableObjects.release(objects, start, keptEnd)
    const surplus = keptEnd < end ? objects.slice(keptEnd, end) : null
    // The objects that leave the object pool
    const dropped =
      broken && surplus ? broken.concat(surplus) : (broken ?? surplus)
    const destroyed = dropped
      ? this.#destroyAndRelease(dropped, this.#pool)
      : undefined
    const released = this.#pool.release(keptCount)
    return isPromiseLike(released)
      ? Promise.all([released, destroyed]).then(EMPTY_FUNC)
      : destroyed
  }

  tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void> {
    return this.#pool.tick(abortSignal)
  }

  async getWait(
    count: number,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<TObject[]> {
    await poolWait({
      pool: this.#pool,
      count,
      hold: true,
      priority,
      abortSignal,
    })
    const objects = this.get(count)
    if (objects.length < count) {
      const errors = await callAll(count - objects.length, () =>
        this.#createObject(obj => {
          this.#heldObjects?.add(obj)
          objects.push(obj)
        }),
      )
      if (errors.length > 0) {
        void this.release(objects)
        void this.#pool.release(count - objects.length)
        throw errors[0]
      }
    }
    return objects
  }

  async use<TResult>(
    count: number,
    func: (
      objects: readonly TObject[],
      abortSignal?: null | IAbortSignalFast,
    ) => PromiseLikeOrValue<TResult>,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<TResult> {
    const objects = await this.getWait(count, priority, abortSignal)
    try {
      return await func(objects, abortSignal)
    } finally {
      void this.release(objects)
    }
  }

  /** Creates an object, and calls onCreated with it as soon as it is there */
  #createObject(onCreated: (obj: TObject) => void): PromiseOrValue<void> {
    const obj = this.#create()
    if (isPromiseLike(obj)) {
      return toPromise(obj).then(o => {
        onCreated(checkCreated(o))
      })
    }
    onCreated(checkCreated(obj))
    return undefined
  }

  /** Destroys the objects, and frees their slots of the given pool after that */
  async #destroyAndRelease(
    objects: readonly TObject[],
    pool: IPool,
  ): Promise<void> {
    const destroy = this.#destroy
    const errors = destroy
      ? await callAll(objects.length, i => destroy(objects[i]))
      : []
    await pool.release(objects.length)
    if (errors.length > 0) {
      throwErrors(
        errors,
        `[ObjectPool] destroy failed for ${errors.length} objects`,
      )
    }
  }

  allocate(count?: null | number): PromiseOrValue<number> {
    if (count != null) {
      checkPoolCount(count, '[ObjectPool][allocate]')
    }
    // The difference can be negative, because getWait holds its slots a moment before it takes the free objects for them
    const createCount = Math.max(
      0,
      Math.min(
        count ?? Infinity,
        this.#ownPool.holdAvailable - this.#availableObjects.size,
      ),
    )
    function getResult(errors: unknown[]): number {
      if (errors.length > 0) {
        throw errors[0]
      }
      return createCount
    }
    const errors = callAll(createCount, () => {
      const stored = this.#createObject(obj => {
        this.#availableObjects.release([obj])
      })
      if (!isPromiseLike(stored)) {
        return undefined
      }
      // The object holds a slot until it is stored. So a call of getWait waits for it and does not create another one
      this.#ownPool.hold(1)
      return stored.finally(() => {
        this.#ownPool.release(1)
      })
    })
    return isPromiseLike(errors) ? errors.then(getResult) : getResult(errors)
  }

  async clear(): Promise<void> {
    while (this.#ownPool.heldCount > 0) {
      // eslint-disable-next-line no-await-in-loop -- After the release of one slot, others can still be held
      await this.#ownPool.tick()
    }
    const objects = this.#availableObjects.get(this.#availableObjects.size)
    // Each object holds a slot until it is destroyed. So another clear waits for that, and so do the calls that need the
    // slot for a new object
    this.#ownPool.hold(objects.length)
    await this.#destroyAndRelease(objects, this.#ownPool)
  }
}
