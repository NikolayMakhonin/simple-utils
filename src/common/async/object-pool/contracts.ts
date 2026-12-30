import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import { type IPool } from 'src/common/async/pool/Pool'
import { type Priority } from 'src/common/async/priority/Priority'
import type {
  PromiseLikeOrValue,
  PromiseOrValue,
} from 'src/common/types/common'

/**
 * Objects for reuse, such as connections or workers. A caller takes some of them, uses them, and gives them back. Each
 * object in use holds a slot of `pool`, so the slots limit how many objects are in use at the same time
 */
export interface IObjectPool<TObject extends object> {
  /** The slots that the objects in use hold */
  readonly pool: IPool
  /** The free objects, which wait for the next caller */
  readonly availableObjects: readonly TObject[]
  /** The objects in use, or null if the object pool does not keep a list of them */
  readonly heldObjects: ReadonlySet<TObject> | null

  /**
   * Takes free objects at once: `count` of them, or all if there are fewer. Unlike getWait, it holds no slots and creates
   * no objects. So before the call, the caller has to hold a slot for each object by the method hold of the property
   * `pool`
   */
  get(count: number): TObject[]

  /**
   * Gives objects back to the object pool, and frees a slot for each of them. These are the objects from the index
   * `start` up to the index `end`, without the one at `end`. The defaults are the start and the end of the array, and an
   * `end` after the end of the array means its end.
   * The object pool keeps at most `pool.heldCountMax` free objects, and none that it takes for broken. It destroys the
   * objects that it does not keep, and frees the slots of these objects after that, also if an object cannot be destroyed.
   * If all slots are free at once, the result is undefined. Otherwise it is a promise that resolves when they are free.
   * The promise rejects if an object cannot be destroyed: with the error, or with an AggregateError of several ones.
   * Throws if fewer slots are held than objects come back, and unless `start` and `end` are integers with
   * 0 <= start <= end
   */
  release(
    objects: readonly TObject[],
    start?: null | number,
    end?: null | number,
  ): PromiseOrValue<void>

  /** Waits for the next release of slots, like the method tick of `pool` */
  tick(abortSignal?: null | IAbortSignalFast): PromiseOrValue<void>

  /**
   * Waits until `pool` can hold `count` slots, holds them, and gives `count` objects: free ones, and new ones for the
   * rest. An empty pool can hold any count, so `count` can also be above `pool.heldCountMax`. The method release gives the
   * objects back together with the slots.
   * An abort ends the wait for the slots, and the promise rejects with the reason of the abort. If a new object cannot be
   * created, the promise rejects with the first error, and the call holds nothing any more
   */
  getWait(
    count: number,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<TObject[]>

  /**
   * Calls func with `count` objects of getWait, and gives them back when func has ended. Gives the result of func, without
   * a wait for the release. So if an object cannot be destroyed then, the error is an unhandled rejection
   */
  use<TResult>(
    count: number,
    func: (
      objects: readonly TObject[],
      abortSignal?: null | IAbortSignalFast,
    ) => PromiseLikeOrValue<TResult>,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<TResult>

  /**
   * Creates objects in advance, until there is a free object for each free slot, but at most `count` new ones. If the
   * slots are shared with other code, the slots that the other code holds count as free here. Gives how many objects it
   * has created. If an object cannot be created, it still creates the others, and then throws or rejects with the first
   * error.
   * Throws also if `count` is a number other than an integer >= 0
   */
  allocate(count?: null | number): PromiseOrValue<number>

  /**
   * Waits until no object is in use, being created, or being destroyed, and then destroys the free objects. Calls that
   * start during the wait make it longer. If an object cannot be destroyed, it still destroys the others, and then rejects
   * with the error, or with an AggregateError of several ones
   */
  clear(): Promise<void>
}
