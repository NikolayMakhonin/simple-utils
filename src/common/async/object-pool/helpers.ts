import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { toPromise } from 'src/common/async/promise/toPromise'
import type {
  PromiseLikeOrValue,
  PromiseOrValue,
} from 'src/common/types/common'

/**
 * Calls func `count` times, with the numbers from 0 on, and does not wait between the calls. After all calls have ended,
 * gives the errors of those that have failed. If func returns no promise, it gives them at once
 */
export function callAll(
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
export function checkCreated<TObject extends object>(
  obj: TObject | null | undefined,
): TObject {
  if (obj == null) {
    throw new Error('[ObjectPool] create returned null or undefined')
  }
  return obj
}

export type ObjectsSplit<TObject> = {
  /** The objects for which isBroken has given false, in their order */
  usable: TObject[]
  /** The objects for which isBroken has given true, in their order, or null if there is none */
  broken: TObject[] | null
}

/** Asks isBroken for each object from the index `start` up to the index `end`, without the one at `end` */
export function splitBroken<TObject>(
  objects: readonly TObject[],
  start: number,
  end: number,
  isBroken: (obj: TObject) => boolean,
): ObjectsSplit<TObject> {
  const usable: TObject[] = []
  let broken: TObject[] | null = null
  for (let i = start; i < end; i++) {
    const obj = objects[i]
    if (isBroken(obj)) {
      broken ??= []
      broken.push(obj)
    } else {
      usable.push(obj)
    }
  }
  return { usable, broken }
}
