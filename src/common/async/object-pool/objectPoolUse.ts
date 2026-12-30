import { type IAbortSignalFast } from '@flemist/abort-controller-fast'
import { type Priority } from 'src/common/async/priority/Priority'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import { type IObjectPool } from './contracts'

/**
 * Calls func with `count` objects of the object pool, and gives them back when func has ended. It takes the objects like
 * the method getWait: it waits for their slots by `priority`, and rejects with the reason of an abort of this wait.
 * Gives the result of func, without a wait for the objects that it gives back. So if an object cannot be destroyed
 * when it goes back, the error is an unhandled rejection
 */
export async function objectPoolUse<TObject extends object, TResult>({
  objectPool,
  count,
  func,
  priority,
  abortSignal,
  isUsable,
}: ObjectPoolUseArgs<TObject, TResult>): Promise<TResult> {
  const objects = await objectPool.getWait(count, priority, abortSignal)
  try {
    if (isUsable) {
      await replaceRejected(objectPool, objects, isUsable)
    }
    return await func(objects, abortSignal)
  } finally {
    giveBack(objectPool, objects, isUsable)
  }
}

export type ObjectPoolUseArgs<TObject extends object, TResult> = {
  objectPool: IObjectPool<TObject>
  /** How many objects func gets */
  count: number
  /** Gets the objects, and the abortSignal of the call */
  func: (
    objects: readonly TObject[],
    abortSignal?: null | IAbortSignalFast,
  ) => PromiseLikeOrValue<TResult>
  priority?: null | Priority
  /** An abort ends the wait for the objects. What it means during func, func decides itself */
  abortSignal?: null | IAbortSignalFast
  /**
   * Tells whether an object can be used. It is asked for each object before func gets it, and again after func has
   * ended. An object for which it gives false is destroyed. Before func, a new object takes its place, so func never
   * gets an object that isUsable rejects. A new object has to be usable: the call rejects if it is not.
   * If isUsable throws, all objects of the call are destroyed, and the call rejects with this error. After func, this
   * error takes the place of what func has returned or thrown.
   * Default: every object can be used
   */
  isUsable?: null | ((obj: TObject) => boolean)
}

/**
 * Swaps each object that isUsable rejects for a new one. At each moment, the array holds exactly the objects that the
 * call holds, so the caller can give them back also after an error here
 */
async function replaceRejected<TObject extends object>(
  objectPool: IObjectPool<TObject>,
  objects: TObject[],
  isUsable: (obj: TObject) => boolean,
): Promise<void> {
  const rejected = takeRejected(objects, isUsable)
  if (!rejected) {
    return
  }
  // If replace fails, the call holds neither the rejected objects nor their slots any more
  const created = await objectPool.replace(rejected)
  const createdCount = created.length
  for (let i = 0; i < createdCount; i++) {
    objects.push(created[i])
  }
  for (let i = 0; i < createdCount; i++) {
    if (!isUsable(created[i])) {
      throw new Error(
        '[objectPoolUse] isUsable rejected an object that the object pool has just created',
      )
    }
  }
}

/**
 * Gives the objects of a call back to the object pool, which destroys those that isUsable rejects and keeps the others.
 * It does not wait for the object pool
 */
function giveBack<TObject extends object>(
  objectPool: IObjectPool<TObject>,
  objects: TObject[],
  isUsable: null | undefined | ((obj: TObject) => boolean),
): void {
  let rejected: TObject[] | null
  try {
    rejected = isUsable ? takeRejected(objects, isUsable) : null
  } catch (error) {
    // Nothing tells which of the objects can be used, so the object pool keeps none of them
    void objectPool.destroy(objects)
    throw error
  }
  void objectPool.release(objects)
  if (rejected) {
    void objectPool.destroy(rejected)
  }
}

/**
 * Takes the objects that isUsable rejects out of the array, and gives them in their order, or null if there is none. It
 * changes the array only after the last answer of isUsable, so an error of isUsable leaves the array as it was
 */
function takeRejected<TObject>(
  objects: TObject[],
  isUsable: (obj: TObject) => boolean,
): TObject[] | null {
  let rejected: TObject[] | null = null
  let usable: TObject[] | null = null
  for (let i = 0, len = objects.length; i < len; i++) {
    const obj = objects[i]
    if (isUsable(obj)) {
      usable?.push(obj)
    } else {
      // All objects before the first rejected one are usable
      usable ??= objects.slice(0, i)
      rejected ??= []
      rejected.push(obj)
    }
  }
  if (usable) {
    const usableCount = usable.length
    for (let i = 0; i < usableCount; i++) {
      objects[i] = usable[i]
    }
    objects.length = usableCount
  }
  return rejected
}
