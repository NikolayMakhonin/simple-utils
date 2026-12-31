import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { toPromise } from 'src/common/async/promise/toPromise'
import { TimeLimitPool } from 'src/common/async/time-limit/TimeLimitPool'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { ClockMock } from 'src/common/time/clock'
import { createObjectPool, getIds, type Item } from './-test/createObjectPool'

/** Gives a function create or destroy whose promises stay pending until the test settles them */
function createManual<T = void>() {
  const promises: ManualPromise<T>[] = []
  return {
    promises,
    func: () => {
      const promise = new ManualPromise<T>()
      promises.push(promise)
      return promise.promise
    },
  }
}

/** Gives a function that tells whether the promise has settled */
function watch(promise: Promise<unknown>): () => boolean {
  let isSettled = false
  function onSettled() {
    isSettled = true
  }
  promise.then(onSettled, onSettled)
  return () => isSettled
}

describe('ObjectPool', () => {
  describe('getWait', () => {
    it('gives free objects, and new ones for the rest', async () => {
      const { objectPool, getState } = createObjectPool()
      expect(objectPool.allocate(1)).toBe(1)
      const items = await objectPool.getWait(2)
      expect(getIds(items)).toEqual([1, 2])
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
      expect(objectPool.release(items)).toBeUndefined()
      expect(getState()).toEqual({ freeIds: [1, 2], heldCount: 0 })
      expect(await objectPool.getWait(0)).toEqual([])
    })

    it('waits until enough slots are free, or until an abort', async () => {
      const { objectPool } = createObjectPool()
      const items = await objectPool.getWait(2)
      const abortController = new AbortControllerFast()
      const aborted = objectPool.getWait(2, null, abortController.signal)
      const waiting = objectPool.getWait(2)
      const isSettled = watch(waiting)
      abortController.abort('reason')
      await expect(aborted).rejects.toBe('reason')
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      void objectPool.release(items)
      expect(getIds(await waiting)).toEqual([1, 2])
    })

    it('lets the call with the smallest priority go first', async () => {
      const { objectPool } = createObjectPool()
      const items = await objectPool.getWait(3)
      const order: number[] = []
      const waiting = [2, 1].map(async priority => {
        const given = await objectPool.getWait(3, priorityCreate(priority))
        order.push(priority)
        void objectPool.release(given)
      })
      void objectPool.release(items)
      await Promise.all(waiting)
      expect(order).toEqual([1, 2])
    })

    it('creates the missing objects at the same time, and holds nothing if one of them fails', async () => {
      const { promises, func } = createManual<Item>()
      const { objectPool, getState } = createObjectPool({
        create: func,
        heldObjects: true,
      })
      const result = objectPool.getWait(3)
      const isSettled = watch(result)
      await waitMicrotasks()
      expect(promises).toHaveLength(3)
      const error = new Error('error')
      promises[1].reject(error)
      await waitMicrotasks()
      // It waits for the others, because they have to come into the pool
      expect(isSettled()).toBe(false)
      promises[0].resolve({ id: 1 })
      promises[2].resolve({ id: 3 })
      await expect(result).rejects.toBe(error)
      expect(getState()).toEqual({ freeIds: [1, 3], heldCount: 0 })
      expect(objectPool.heldObjects!.size).toBe(0)
    })
  })

  describe('get', () => {
    it('takes only free objects, and holds no slots', () => {
      const { objectPool, getState } = createObjectPool()
      void objectPool.allocate(2)
      objectPool.slots.hold(3)
      const items = objectPool.get(3)
      expect(getIds(items)).toEqual([1, 2])
      expect(getState()).toEqual({ freeIds: [], heldCount: 3 })
      expect(objectPool.release(items)).toBeUndefined()
      expect(getState()).toEqual({ freeIds: [1, 2], heldCount: 1 })
    })
  })

  describe('release', () => {
    it('takes the objects from start up to end, by default all of them', async () => {
      const { objectPool, getState } = createObjectPool()
      const items = await objectPool.getWait(3)
      void objectPool.release(items, 1, 2)
      expect(getState()).toEqual({ freeIds: [2], heldCount: 2 })
      // An end after the end of the array means its end
      void objectPool.release(items, 2, 10)
      expect(getState()).toEqual({ freeIds: [2, 3], heldCount: 1 })
      void objectPool.release(items, 4, 5)
      expect(getState()).toEqual({ freeIds: [2, 3], heldCount: 1 })
      void objectPool.release(items, null, 1)
      expect(getState()).toEqual({ freeIds: [2, 3, 1], heldCount: 0 })
    })

    it('keeps at most heldCountMax objects, destroys the others at the same time, and then frees their slots', async () => {
      const { promises, func } = createManual()
      const { objectPool, getState } = createObjectPool({
        pool: new Pool(1),
        heldObjects: true,
        destroy: func,
      })
      // An empty pool can hold any count
      const items = await objectPool.getWait(3)
      const released = toPromise(objectPool.release(items))
      const isSettled = watch(released)
      expect(promises).toHaveLength(2)
      expect(objectPool.heldObjects!.size).toBe(0)
      promises[0].resolve()
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      expect(getState()).toEqual({ freeIds: [1], heldCount: 2 })
      promises[1].resolve()
      await released
      expect(getState()).toEqual({ freeIds: [1], heldCount: 0 })
    })

    it('rejects if an object cannot be destroyed, and frees its slot', async () => {
      const error = new Error('error')
      const { objectPool, getState } = createObjectPool({
        pool: new Pool(1),
        destroy: () => {
          throw error
        },
      })
      const items = await objectPool.getWait(2)
      await expect(objectPool.release(items)).rejects.toBe(error)
      expect(getState()).toEqual({ freeIds: [1], heldCount: 0 })
    })

    it('without destroy, only drops the objects that the pool does not keep', async () => {
      const { objectPool, getState } = createObjectPool({
        pool: new Pool(1),
        destroy: null,
      })
      await objectPool.release(await objectPool.getWait(2))
      expect(getState()).toEqual({ freeIds: [1], heldCount: 0 })
    })

    it('throws before any change for a wrong range, and for more objects than held slots', async () => {
      const { objectPool, getState } = createObjectPool({ heldObjects: true })
      const items = await objectPool.getWait(2)
      expect(() => objectPool.release(items, 0, 1.5)).toThrow(
        '[ObjectPool][release] start (0) and end (1.5) should be integers with 0 <= start <= end',
      )
      expect(() => objectPool.release([...items, { id: 3 }])).toThrow(
        '[ObjectPool][release] count (3) > releaseAvailable (2)',
      )
      expect(objectPool.heldObjects!.size).toBe(2)
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
    })

    it('with a pool that frees its slots later, takes and destroys the objects at once, and waits for the slots', async () => {
      const clock = new ClockMock()
      const { objectPool, destroyedIds, getState } = createObjectPool({
        pool: new TimeLimitPool({ pool: new Pool(1), time: 1000, clock }),
      })
      // It keeps one of the two objects and destroys the other, and then it keeps the only one
      for (const count of [2, 1]) {
        const items = await objectPool.getWait(count)
        const released = toPromise(objectPool.release(items))
        const isSettled = watch(released)
        expect(getIds(objectPool.availableObjects)).toEqual([1])
        expect(destroyedIds).toEqual([2])
        await waitMicrotasks()
        expect(isSettled()).toBe(false)
        expect(objectPool.slots.holdAvailable).toBe(0)
        // The only free object is there already
        expect(objectPool.allocate()).toBe(0)
        clock.time.addValue(1000)
        await released
        expect(getState()).toEqual({ freeIds: [1], heldCount: 0 })
      }
    })
  })

  describe('destroy', () => {
    it('destroys the objects at the same time, and then frees their slots', async () => {
      const { promises, func } = createManual()
      const { objectPool, getState } = createObjectPool({
        heldObjects: true,
        destroy: func,
      })
      const items = await objectPool.getWait(3)
      const destroyed = objectPool.destroy([items[0], items[1]])
      const isSettled = watch(destroyed)
      expect(promises).toHaveLength(2)
      expect([...objectPool.heldObjects!]).toEqual([items[2]])
      promises[0].resolve()
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      expect(getState()).toEqual({ freeIds: [], heldCount: 3 })
      promises[1].resolve()
      await destroyed
      expect(getState()).toEqual({ freeIds: [], heldCount: 1 })
    })

    it('frees the slot also if an object cannot be destroyed, and rejects with the error', async () => {
      const error = new Error('error')
      const { objectPool, getState } = createObjectPool({
        destroy: () => {
          throw error
        },
      })
      const items = await objectPool.getWait(1)
      await expect(objectPool.destroy(items)).rejects.toBe(error)
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    })

    it('rejects before any change for more objects than held slots', async () => {
      const { objectPool, destroyedIds, getState } = createObjectPool({
        heldObjects: true,
      })
      const items = await objectPool.getWait(1)
      await expect(objectPool.destroy([...items, { id: 2 }])).rejects.toThrow(
        '[ObjectPool][destroy] count (2) > releaseAvailable (1)',
      )
      expect(destroyedIds).toEqual([])
      expect(objectPool.heldObjects!.size).toBe(1)
      expect(getState()).toEqual({ freeIds: [], heldCount: 1 })
    })
  })

  describe('replace', () => {
    it('destroys the objects, creates new ones after that, and keeps their slots held', async () => {
      const { promises, func } = createManual()
      const { objectPool, getState } = createObjectPool({
        heldObjects: true,
        destroy: func,
      })
      const items = await objectPool.getWait(2)
      const replaced = objectPool.replace([items[0]])
      const isSettled = watch(replaced)
      await waitMicrotasks()
      expect(promises).toHaveLength(1)
      expect(isSettled()).toBe(false)
      // No new object exists while the old one is being destroyed
      expect([...objectPool.heldObjects!]).toEqual([items[1]])
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
      promises[0].resolve()
      const created = await replaced
      expect(getIds(created)).toEqual([3])
      expect(getIds([...objectPool.heldObjects!])).toEqual([2, 3])
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
      void objectPool.release(created)
      expect(getState()).toEqual({ freeIds: [3], heldCount: 1 })
    })

    it('without destroy, only creates the new objects', async () => {
      const { objectPool, getState } = createObjectPool({ destroy: null })
      const created = await objectPool.replace(await objectPool.getWait(2))
      expect(getIds(created)).toEqual([3, 4])
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
    })

    it('if an object cannot be destroyed, creates no object, frees the slots, and rejects with the error or an AggregateError', async () => {
      const { objectPool, getState } = createObjectPool({
        heldObjects: true,
        destroy: ({ id }) => {
          throw new Error(`error ${id}`)
        },
      })
      const items = await objectPool.getWait(3)
      await expect(objectPool.replace([items[1]])).rejects.toEqual(
        new Error('error 2'),
      )
      expect(getState()).toEqual({ freeIds: [], heldCount: 2 })
      const error: unknown = await objectPool
        .replace([items[0], items[2]])
        .catch((o: unknown) => o)
      expect(error).toBeInstanceOf(AggregateError)
      expect(error).toMatchObject({
        message: '[ObjectPool] destroy failed for 2 objects',
        errors: [new Error('error 1'), new Error('error 3')],
      })
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
      expect(objectPool.heldObjects!.size).toBe(0)
      // No object has been created in place of the three
      expect(getIds(await objectPool.getWait(1))).toEqual([4])
    })

    it('if a new object cannot be created, rejects with the first error, and the caller holds neither the objects nor their slots', async () => {
      const error = new Error('error')
      let createdCount = 0
      const { objectPool, destroyedIds, getState } = createObjectPool({
        heldObjects: true,
        create: () => {
          createdCount++
          if (createdCount === 3) {
            throw error
          }
          return { id: createdCount }
        },
      })
      const items = await objectPool.getWait(2)
      await expect(objectPool.replace(items)).rejects.toBe(error)
      expect(destroyedIds).toEqual([1, 2])
      // The object pool keeps the new object that it could create
      expect(getState()).toEqual({ freeIds: [4], heldCount: 0 })
      expect(objectPool.heldObjects!.size).toBe(0)
    })

    it('rejects before any change for more objects than held slots', async () => {
      const { objectPool, destroyedIds, getState } = createObjectPool({
        heldObjects: true,
      })
      const items = await objectPool.getWait(1)
      await expect(objectPool.replace([...items, { id: 2 }])).rejects.toThrow(
        '[ObjectPool][replace] count (2) > releaseAvailable (1)',
      )
      expect(destroyedIds).toEqual([])
      expect(objectPool.heldObjects!.size).toBe(1)
      expect(getState()).toEqual({ freeIds: [], heldCount: 1 })
    })
  })

  describe('allocate', () => {
    it('creates objects until each free slot has a free object, but at most count new ones', () => {
      const { objectPool, getState } = createObjectPool()
      expect(objectPool.allocate(0)).toBe(0)
      expect(objectPool.allocate(1)).toBe(1)
      objectPool.slots.hold(1)
      expect(objectPool.allocate(5)).toBe(1)
      expect(getState()).toEqual({ freeIds: [1, 2], heldCount: 1 })
      // There are more free objects than free slots now
      objectPool.slots.hold(1)
      expect(objectPool.allocate()).toBe(0)
      void objectPool.slots.release(2)
      expect(objectPool.allocate()).toBe(1)
      expect(getState()).toEqual({ freeIds: [1, 2, 3], heldCount: 0 })
    })

    it('with a shared pool, creates objects also for the slots that other code holds', () => {
      const pool = new Pool(3)
      const { objectPool } = createObjectPool({ pool })
      pool.hold(2)
      expect(objectPool.allocate()).toBe(3)
    })

    it('lets the call of another method wait for an object that it creates', async () => {
      const { promises, func } = createManual<Item>()
      const { objectPool, getState } = createObjectPool({
        pool: new Pool(1),
        create: func,
      })
      const allocated = objectPool.allocate()
      const waiting = objectPool.getWait(1)
      await waitMicrotasks()
      expect(promises).toHaveLength(1)
      expect(getState()).toEqual({ freeIds: [], heldCount: 1 })
      promises[0].resolve({ id: 1 })
      expect(await allocated).toBe(1)
      expect(getIds(await waiting)).toEqual([1])
      expect(promises).toHaveLength(1)
    })

    it('after an error of create, keeps the other objects and holds no slot', async () => {
      const error = new Error('error')
      let createdCount = 0
      const { objectPool, getState } = createObjectPool({
        create: () => {
          createdCount++
          if (createdCount === 2) {
            throw error
          }
          return { id: createdCount }
        },
      })
      expect(() => objectPool.allocate()).toThrow(error)
      expect(getState()).toEqual({ freeIds: [1, 3], heldCount: 0 })

      const { promises, func } = createManual<Item>()
      const asynchronous = createObjectPool({ create: func })
      const allocated = asynchronous.objectPool.allocate(2)
      promises[0].reject(error)
      promises[1].resolve({ id: 2 })
      await expect(allocated).rejects.toBe(error)
      expect(asynchronous.getState()).toEqual({ freeIds: [2], heldCount: 0 })
    })

    it('rejects with the first error after all calls of create have ended, also if some of them give no promise', async () => {
      const promise = new ManualPromise<Item>()
      let createdCount = 0
      const { objectPool, getState } = createObjectPool({
        create: () => {
          createdCount++
          if (createdCount === 1) {
            return promise.promise
          }
          throw new Error(`error ${createdCount}`)
        },
      })
      const allocated = toPromise(objectPool.allocate())
      const isSettled = watch(allocated)
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      expect(getState()).toEqual({ freeIds: [], heldCount: 1 })
      promise.reject(new Error('error 1'))
      await expect(allocated).rejects.toThrow('error 2')
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    })

    it('throws for a count other than an integer >= 0', () => {
      const { objectPool, getState } = createObjectPool()
      for (const count of [0.5, -1, NaN]) {
        expect(() => objectPool.allocate(count)).toThrow(
          `[ObjectPool][allocate] count (${count}) should be an integer >= 0`,
        )
      }
      expect(getState().freeIds).toEqual([])
    })
  })

  describe('clear', () => {
    it('destroys the free objects at the same time, and the calls after it get new ones', async () => {
      const { promises, func } = createManual()
      const { objectPool, getState } = createObjectPool({ destroy: func })
      void objectPool.allocate(2)
      const cleared = objectPool.clear()
      expect(promises).toHaveLength(2)
      expect(getState().freeIds).toEqual([])
      // It needs a slot of an object that is still being destroyed
      const waiting = objectPool.getWait(2)
      const isSettled = watch(waiting)
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      promises.forEach(o => {
        o.resolve()
      })
      await cleared
      expect(getIds(await waiting)).toEqual([3, 4])
    })

    it('waits until the objects in use come back', async () => {
      const { objectPool, destroyedIds, getState } = createObjectPool()
      const items = await objectPool.getWait(2)
      const cleared = objectPool.clear()
      const isSettled = watch(cleared)
      void objectPool.release(items, 0, 1)
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      expect(destroyedIds).toEqual([])
      void objectPool.release(items, 1)
      await cleared
      expect(destroyedIds).toEqual([1, 2])
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    })

    it('waits for an object that allocate creates', async () => {
      const { promises, func } = createManual<Item>()
      const { objectPool, destroyedIds } = createObjectPool({ create: func })
      const allocated = objectPool.allocate(1)
      const cleared = objectPool.clear()
      const isSettled = watch(cleared)
      await waitMicrotasks()
      expect(isSettled()).toBe(false)
      promises[0].resolve({ id: 1 })
      await allocated
      await cleared
      expect(destroyedIds).toEqual([1])
    })

    it('waits for the objects that release and another clear destroy', async () => {
      const { promises, func } = createManual()
      const { objectPool } = createObjectPool({
        pool: new Pool(1),
        destroy: func,
      })
      const released = objectPool.release(await objectPool.getWait(2))
      const cleared = [objectPool.clear(), objectPool.clear()]
      const isSettled = cleared.map(watch)
      await waitMicrotasks()
      expect(promises).toHaveLength(1)
      promises[0].resolve()
      await released
      await waitMicrotasks()
      expect(promises).toHaveLength(2)
      expect(isSettled.map(o => o())).toEqual([false, false])
      promises[1].resolve()
      await Promise.all(cleared)
    })

    it('destroys the other objects after an error, and rejects with the error or an AggregateError', async () => {
      async function test(idsWithError: number[]) {
        const destroyedIds: number[] = []
        const { objectPool, getState } = createObjectPool({
          destroy: ({ id }) => {
            destroyedIds.push(id)
            if (idsWithError.includes(id)) {
              throw new Error(`error ${id}`)
            }
          },
        })
        void objectPool.allocate()
        const error: unknown = await objectPool.clear().catch((o: unknown) => o)
        expect(destroyedIds).toEqual([1, 2, 3])
        expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
        return error
      }
      expect(await test([2])).toEqual(new Error('error 2'))
      const error = await test([1, 3])
      expect(error).toBeInstanceOf(AggregateError)
      expect(error).toMatchObject({
        message: '[ObjectPool] destroy failed for 2 objects',
        errors: [new Error('error 1'), new Error('error 3')],
      })
    })

    it('with a shared pool, waits only for the slots of its own objects', async () => {
      const pool = new Pool(3)
      const { objectPool, destroyedIds } = createObjectPool({ pool })
      void objectPool.allocate(1)
      pool.hold(1)
      await objectPool.clear()
      expect(destroyedIds).toEqual([1])
    })
  })

  it('throws if create gives no object', async () => {
    const message = '[ObjectPool] create returned null or undefined'
    for (const isAsync of [false, true]) {
      const { objectPool, getState } = createObjectPool({
        create: () =>
          (isAsync ? Promise.resolve(null) : undefined) as unknown as Item,
      })
      await expect(objectPool.getWait(1)).rejects.toThrow(message)
      await expect(
        (async () => {
          await objectPool.allocate()
        })(),
      ).rejects.toThrow(message)
      expect(getState()).toEqual({ freeIds: [], heldCount: 0 })
    }
  })

  it('heldObjects lists the objects in use, also in a given set', async () => {
    const heldObjects = new Set<Item>()
    expect(createObjectPool().objectPool.heldObjects).toBeNull()
    for (const option of [true, heldObjects]) {
      const { objectPool } = createObjectPool({ heldObjects: option })
      void objectPool.allocate(1)
      const items = await objectPool.getWait(2)
      expect([...objectPool.heldObjects!]).toEqual(items)
      void objectPool.release(items, 0, 1)
      expect([...objectPool.heldObjects!]).toEqual([items[1]])
    }
    expect(getIds([...heldObjects])).toEqual([2])
  })

  it('stores the free objects in the given store', async () => {
    const free: Item[] = [{ id: 100 }]
    const { objectPool } = createObjectPool({
      availableObjects: {
        objects: free,
        get size() {
          return free.length
        },
        get: count => free.splice(0, count),
        release: (items, start, end) => {
          free.push(...items.slice(start ?? 0, end ?? undefined))
        },
      },
    })
    const items = await objectPool.getWait(2)
    expect(getIds(items)).toEqual([100, 1])
    void objectPool.release(items)
    expect(getIds(free)).toEqual([100, 1])
  })

  it('tick waits for the next release of slots', async () => {
    const { objectPool } = createObjectPool()
    expect(objectPool.tick()).toBeUndefined()
    const items = await objectPool.getWait(2)
    const tick = toPromise(objectPool.tick())
    const isSettled = watch(tick)
    await waitMicrotasks()
    expect(isSettled()).toBe(false)
    void objectPool.release(items, 0, 1)
    await tick
    const abortController = new AbortControllerFast()
    const aborted = objectPool.tick(abortController.signal)
    abortController.abort('reason')
    await expect(aborted).rejects.toBe('reason')
  })
})
