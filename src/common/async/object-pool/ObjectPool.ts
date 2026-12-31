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
import { callAll, checkCreated } from './helpers'
import { type IStackPool, StackPool } from './StackPool'

export type ObjectPoolArgs<TObject extends object> = {
  /**
   * Each object in use holds a slot of it. Other code can hold slots of the same pool. To hold slots for the method get,
   * use the property `slots`. The object pool does not know the slots that a caller holds by this pool itself
   */
  pool: IPool
  /** Stores the free objects. The default is a new StackPool */
  availableObjects?: null | IStackPool<TObject>
  /** With true, the object pool keeps a list of the objects in use. With a set, it keeps the list in this set */
  heldObjects?: null | boolean | Set<TObject>
  /** Creates an object. Several calls of it can run at the same time, one for each missing object */
  create: () => PromiseLikeOrValue<TObject>
  /** Destroys an object that leaves the object pool. Several calls of it can run at the same time too */
  destroy?: null | ((obj: TObject) => PromiseLikeOrValue<void>)
}

/** An object pool that creates an object when a caller needs one and none is free, and keeps it for the next callers */
export class ObjectPool<
  TObject extends object,
> implements IObjectPool<TObject> {
  // The pool of the options and #ownPool as one, so each slot of it is a slot of both
  readonly #slots: IPool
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

  constructor({
    pool,
    availableObjects,
    heldObjects,
    create,
    destroy,
  }: ObjectPoolArgs<TObject>) {
    this.#ownPool = new Pool(pool.heldCountMax)
    this.#slots = new Pools(pool, this.#ownPool)
    this.#availableObjects = availableObjects ?? new StackPool()
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- The value false has to give null too
    this.#heldObjects = heldObjects === true ? new Set() : heldObjects || null
    this.#create = create
    this.#destroy = destroy
  }

  get slots(): IPool {
    return this.#slots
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
      this.#slots.releaseAvailable,
      false,
      '[ObjectPool][release]',
    )
    this.#deleteHeld(objects, startIndex, count)
    // There can be more objects than the object pool keeps, because an empty pool lets one caller hold more slots than
    // heldCountMax. The number of the free slots would be a wrong limit. A call of getWait holds its slots a moment before
    // it takes the objects for them, and in between, these objects are still free ones
    const keptCount = Math.min(
      count,
      Math.max(0, this.#ownPool.heldCountMax - this.#availableObjects.size),
    )
    const keptEnd = startIndex + keptCount
    this.#availableObjects.release(objects, startIndex, keptEnd)
    const destroyed =
      keptCount < count
        ? this.#destroyAndRelease(
            objects.slice(keptEnd, startIndex + count),
            this.#slots,
          )
        : undefined
    const released = this.#slots.release(keptCount)
    return isPromiseLike(released)
      ? Promise.all([released, destroyed]).then(EMPTY_FUNC)
      : destroyed
  }

  async destroy(objects: readonly TObject[]): Promise<void> {
    const count = limitPoolRelease(
      objects.length,
      this.#slots.releaseAvailable,
      false,
      '[ObjectPool][destroy]',
    )
    this.#deleteHeld(objects, 0, count)
    await this.#destroyAndRelease(objects, this.#slots)
  }

  async replace(objects: readonly TObject[]): Promise<TObject[]> {
    const count = limitPoolRelease(
      objects.length,
      this.#slots.releaseAvailable,
      false,
      '[ObjectPool][replace]',
    )
    this.#deleteHeld(objects, 0, count)
    const destroy = this.#destroy
    const errors = destroy ? await callAll(count, i => destroy(objects[i])) : []
    if (errors.length > 0) {
      // The caller gets no objects, so the slots of the given ones must not stay held either
      void this.#slots.release(count)
      throwErrors(
        errors,
        `[ObjectPool] destroy failed for ${errors.length} objects`,
      )
    }
    // A new object takes the slot of a given one, so it is created only after the given ones are destroyed
    const created: TObject[] = []
    const createErrors = await this.#createMissing(created, count)
    if (createErrors.length > 0) {
      void this.release(created)
      void this.#slots.release(count - created.length)
      throw createErrors[0]
    }
    return created
  }

  tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void> {
    return this.#slots.tick(abortSignal)
  }

  async getWait(
    count: number,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<TObject[]> {
    await poolWait({
      pool: this.#slots,
      count,
      hold: true,
      priority,
      abortSignal,
    })
    const objects = this.get(count)
    if (objects.length < count) {
      const errors = await this.#createMissing(objects, count)
      if (errors.length > 0) {
        void this.release(objects)
        void this.#slots.release(count - objects.length)
        throw errors[0]
      }
    }
    return objects
  }

  /**
   * Starts the creation of as many objects as the array lacks to `count`, all at the same time. Each created object comes
   * into the array and onto the list of the objects in use. Gives the errors of the creations that failed, after all of
   * them have ended
   */
  #createMissing(objects: TObject[], count: number): PromiseOrValue<unknown[]> {
    // Its callers handle the errors themselves. As an async method that handled them too, it allocated 424 bytes more
    // for each call that creates an object
    return callAll(count - objects.length, () =>
      this.#createObject(obj => {
        this.#heldObjects?.add(obj)
        objects.push(obj)
      }),
    )
  }

  /** Takes `count` objects, from the index `start` on, off the list of the objects in use */
  #deleteHeld(objects: readonly TObject[], start: number, count: number): void {
    const heldObjects = this.#heldObjects
    if (heldObjects) {
      for (let i = 0; i < count; i++) {
        heldObjects.delete(objects[start + i])
      }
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
