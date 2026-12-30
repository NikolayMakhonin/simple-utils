import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { createObjectPool, getIds, type Item } from './-test/createObjectPool'
import { objectPoolUse } from './objectPoolUse'
import { ObjectPoolWrapper } from './ObjectPoolWrapper'

describe('objectPoolUse', () => {
  it('gives the result of func, and gives the objects back after func has ended', async () => {
    const result = new ManualPromise<string>()
    const { objectPool, getState } = createObjectPool()
    const { signal } = new AbortControllerFast()
    const used = objectPoolUse({
      objectPool,
      count: 2,
      func: (items, abortSignal) => {
        expect(getIds(items)).toEqual([1, 2])
        expect(abortSignal).toBe(signal)
        return result.promise
      },
      abortSignal: signal,
    })
    await waitMicrotasks()
    expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
    result.resolve('result')
    expect(await used).toBe('result')
    expect(getState()).toEqual({ freeIds: [1, 2], heldCount: 0 })
  })

  it('gives the objects back also after an error of func', async () => {
    const { objectPool, getState } = createObjectPool()
    const error = new Error('error')
    await expect(
      objectPoolUse({
        objectPool,
        count: 1,
        func: () => {
          throw error
        },
      }),
    ).rejects.toBe(error)
    expect(getState()).toEqual({ freeIds: [1], heldCount: 0 })
  })

  it('waits for its objects as getWait does, by its priority and until an abort', async () => {
    const { objectPool } = createObjectPool()
    const items = await objectPool.getWait(3)
    const abortController = new AbortControllerFast()
    const func = vi.fn()
    const aborted = objectPoolUse({
      objectPool,
      count: 3,
      func,
      abortSignal: abortController.signal,
    })
    const order: number[] = []
    const waiting = [2, 1].map(priority =>
      objectPoolUse({
        objectPool,
        count: 3,
        priority: priorityCreate(priority),
        func: () => {
          order.push(priority)
        },
      }),
    )
    abortController.abort('reason')
    await expect(aborted).rejects.toBe('reason')
    void objectPool.release(items)
    await Promise.all(waiting)
    expect(order).toEqual([1, 2])
    expect(func).not.toHaveBeenCalled()
  })

  describe('isUsable', () => {
    /** Gives a function isUsable that rejects the objects with the ids of the returned set */
    function createIsUsable() {
      const rejectedIds = new Set<number>()
      return {
        rejectedIds,
        isUsable: (item: Item) => !rejectedIds.has(item.id),
      }
    }

    it('before func, swaps an object that it rejects for a new one', async () => {
      const { rejectedIds, isUsable } = createIsUsable()
      const { objectPool, destroyedIds, getState } = createObjectPool()
      const args = { objectPool, count: 2, func: getIds, isUsable }
      expect(await objectPoolUse(args)).toEqual([1, 2])
      // An object becomes unusable while it lies free
      rejectedIds.add(2)
      expect(await objectPoolUse(args)).toEqual([1, 3])
      expect(destroyedIds).toEqual([2])
      expect(getState()).toEqual({ freeIds: [1, 3], heldCount: 0 })
    })

    it('after func, destroys an object that it rejects, and keeps the others', async () => {
      const { rejectedIds, isUsable } = createIsUsable()
      const { objectPool, destroyedIds, getState } = createObjectPool()
      const error = new Error('error')
      await expect(
        objectPoolUse({
          objectPool,
          count: 2,
          isUsable,
          func: items => {
            rejectedIds.add(items[0].id)
            throw error
          },
        }),
      ).rejects.toBe(error)
      // The object pool frees the slot of a destroyed object a moment later
      await waitMicrotasks()
      expect(destroyedIds).toEqual([1])
      expect(getState()).toEqual({ freeIds: [2], heldCount: 0 })
      expect(
        await objectPoolUse({ objectPool, count: 2, isUsable, func: getIds }),
      ).toEqual([2, 3])
    })

    it('rejects if it rejects an object that the object pool has just created, and holds nothing after that', async () => {
      const { objectPool, destroyedIds, getState } = createObjectPool()
      const func = vi.fn()
      await expect(
        objectPoolUse({ objectPool, count: 1, func, isUsable: () => false }),
      ).rejects.toThrow(
        '[objectPoolUse] isUsable rejected an object that the object pool has just created',
      )
      expect(func).not.toHaveBeenCalled()
      await waitMicrotasks()
      // The first object, and the one that took its place
      expect(destroyedIds).toEqual([1, 2])
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    })

    it('if it throws, the call rejects with its error, and the object pool keeps none of the objects', async () => {
      const error = new Error('error')
      const { objectPool, destroyedIds, getState } = createObjectPool()
      const func = vi.fn()
      await expect(
        objectPoolUse({
          objectPool,
          count: 2,
          func,
          isUsable: () => {
            throw error
          },
        }),
      ).rejects.toBe(error)
      expect(func).not.toHaveBeenCalled()
      await waitMicrotasks()
      expect(destroyedIds).toEqual([1, 2])
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    })

    it('if it throws after func, the call rejects with its error in place of the result or the error of func', async () => {
      const error = new Error('error')
      for (const funcError of [null, new Error('func')]) {
        const { objectPool, destroyedIds, getState } = createObjectPool()
        let isFuncEnded = false
        await expect(
          objectPoolUse({
            objectPool,
            count: 2,
            isUsable: () => {
              if (isFuncEnded) {
                throw error
              }
              return true
            },
            func: () => {
              isFuncEnded = true
              if (funcError) {
                throw funcError
              }
            },
          }),
        ).rejects.toBe(error)
        await waitMicrotasks()
        expect(destroyedIds).toEqual([1, 2])
        expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
      }
    })

    it('if the object pool cannot swap an object, the call rejects with the error, and gives the other objects back', async () => {
      const { rejectedIds, isUsable } = createIsUsable()
      const error = new Error('error')
      let createdCount = 0
      const { objectPool, destroyedIds, getState } = createObjectPool({
        create: () => {
          createdCount++
          if (createdCount === 3) {
            throw error
          }
          return { id: createdCount }
        },
      })
      expect(
        await objectPoolUse({ objectPool, count: 2, isUsable, func: getIds }),
      ).toEqual([1, 2])
      rejectedIds.add(1)
      const func = vi.fn()
      await expect(
        objectPoolUse({ objectPool, count: 2, isUsable, func }),
      ).rejects.toBe(error)
      expect(func).not.toHaveBeenCalled()
      await waitMicrotasks()
      expect(destroyedIds).toEqual([1])
      expect(getState()).toEqual({ freeIds: [2], heldCount: 0 })
    })

    it('takes, swaps, gives back, and destroys through the given object pool, so a wrapper of the pool sees each of these calls', async () => {
      const calls: string[] = []
      class ObjectPoolLogged extends ObjectPoolWrapper<Item> {
        override getWait(count: number) {
          calls.push('getWait')
          return super.getWait(count)
        }

        override release(objects: readonly Item[]) {
          calls.push('release')
          return super.release(objects)
        }

        override destroy(objects: readonly Item[]) {
          calls.push('destroy')
          return super.destroy(objects)
        }

        override replace(objects: readonly Item[]) {
          calls.push('replace')
          return super.replace(objects)
        }
      }

      const { rejectedIds, isUsable } = createIsUsable()
      const objectPool = new ObjectPoolLogged(createObjectPool().objectPool)
      // No object is rejected, so nothing is swapped or destroyed
      await objectPoolUse({ objectPool, count: 2, isUsable, func: getIds })
      expect(calls).toEqual(['getWait', 'release'])
      calls.length = 0
      rejectedIds.add(1)
      const result = await objectPoolUse({
        objectPool,
        count: 2,
        isUsable,
        func: items => {
          rejectedIds.add(items[0].id)
          return getIds(items)
        },
      })
      expect(result).toEqual([2, 3])
      expect(calls).toEqual(['getWait', 'replace', 'release', 'destroy'])
    })
  })
})
