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
import { checkRange } from './checkRange'
import { type IObjectPool } from './contracts'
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

  constructor({
    pool,
    availableObjects,
    heldObjects,
    create,
    destroy,
  }: ObjectPoolArgs<TObject>) {
    this.#ownPool = new Pool(pool.heldCountMax)
    this.#pool = new Pools(pool, this.#ownPool)
    this.#availableObjects = availableObjects ?? new StackPool()
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- The value false has to give null too
    this.#heldObjects = heldObjects === true ? new Set() : heldObjects || null
    this.#create = create
    this.#destroy = destroy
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
    if (this.#heldObjects) {
      for (let i = 0; i < count; i++) {
        this.#heldObjects.delete(objects[startIndex + i])
      }
    }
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
            this.#pool,
          )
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
    if (errors.length === 1) {
      throw errors[0]
    }
    if (errors.length > 1) {
      throw new AggregateError(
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

/**
 * Calls func `count` times, with the numbers from 0 on, and does not wait between the calls. After all calls have ended,
 * gives the errors of those that have failed. If func returns no promise, it gives them at once
 */
function callAll(
  count: number,
  func: (index: number) => PromiseLikeOrValue<void>,
): PromiseOrValue<unknown[]> {
  const errors: unknown[] = []
  let promises: Promise<void>[] | null = null
  function addError(error: unknown): void {
    errors.push(error)
  }
  for (let i = 0; i < count; i++) {
    try {
      const result = func(i)
      if (isPromiseLike(result)) {
        promises ??= []
        promises.push(toPromise(result).catch(addError))
      }
    } catch (error) {
      addError(error)
    }
  }
  return promises ? Promise.all(promises).then(() => errors) : errors
}

/**
 * Gives the object that the function `create` has returned. Throws if it is null or undefined, which code without the
 * checks of TypeScript can return
 */
function checkCreated<TObject extends object>(
  obj: TObject | null | undefined,
): TObject {
  if (obj == null) {
    throw new Error('[ObjectPool] create returned null or undefined')
  }
  return obj
}
