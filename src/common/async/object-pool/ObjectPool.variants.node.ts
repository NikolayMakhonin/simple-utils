import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { createTestVariants } from '@flemist/test-variants'
import { describe, expect, it } from 'vitest'
import { type IPool, Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { Pools } from 'src/common/async/pool/Pools'
import { TimeLimitPool } from 'src/common/async/time-limit/TimeLimitPool'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { Random, randomBoolean, randomInt } from 'src/common/random'
import { ClockMock, type IClock } from 'src/common/time/clock'
import type { PromiseOrValue } from 'src/common/types/common'
import { ObjectPool } from './ObjectPool'
import { objectPoolUse } from './objectPoolUse'

type Item = {
  isUsed: boolean
  /** It is true as soon as destroy has been called */
  isDestroyed: boolean
  /** It is true when that call of destroy has ended. Until then, the object still exists */
  isDestroyEnded: boolean
  /**
   * What the function isUsable of the test gives for the object. It becomes false at a random moment, while a call uses
   * the object or while the object lies free
   */
  isUsable: boolean
  /**
   * The object must not come back into the object pool: objectPoolUse has got false for it from isUsable, or the test
   * has given it to the method destroy or replace
   */
  isDiscarded: boolean
}

type Args = {
  poolKind: 'Pool' | 'Pools' | 'TimeLimitPool'
  heldCountMax: number
  /** Decides everything that happens */
  callsSeed: number
}

const CALLS_COUNT = 15

/** An error that a call is allowed to end with */
class ExpectedError extends Error {}

describe('ObjectPool', () => {
  const testVariants = createTestVariants(async (args: Args) => {
    const failures = await testCalls(args)
    if (failures.size > 0) {
      throw new Error([...failures].join('\n'))
    }
  })

  it('gives each object to one call at a time, and destroys each object once', async () => {
    const { iterations } = await testVariants({
      poolKind: ['Pool', 'Pools', 'TimeLimitPool'],
      heldCountMax: [0, 1, 2, 4],
      callsSeed: Array.from({ length: 200 }, (_, i) => i),
    })
    expect(iterations).toBe(2400)
  })
})

function createPool({ poolKind, heldCountMax }: Args, clock: IClock): IPool {
  const pool = new Pool(heldCountMax)
  return poolKind === 'Pools'
    ? new Pools(pool, new Pool(heldCountMax + 1))
    : poolKind === 'TimeLimitPool'
      ? new TimeLimitPool({ pool, time: 2, clock })
      : pool
}

/** Makes random calls at random times. Gives a text for each rule that has been broken */
async function testCalls(args: Args): Promise<Set<string>> {
  const { heldCountMax, callsSeed } = args
  const rnd = new Random(callsSeed)
  const clock = new ClockMock()
  const failures = new Set<string>()
  const items: Item[] = []

  function check(isRight: boolean, message: string): void {
    if (!isRight) {
      failures.add(message)
    }
  }

  function isOneOf(count: number): boolean {
    return randomInt(rnd, 0, count) === 0
  }

  /** Calls func at once, or after some milliseconds */
  function callSoon<T>(func: () => T): PromiseOrValue<T> {
    const time = randomInt(rnd, 0, 4)
    return time === 0 ? func() : delay(time, null, clock).then(func)
  }

  const pool = createPool(args, clock)
  const objectPool = new ObjectPool<Item>({
    pool,
    heldObjects: true,
    create: () =>
      callSoon(() => {
        if (isOneOf(10)) {
          throw new ExpectedError('create')
        }
        const item = {
          isUsed: false,
          isDestroyed: false,
          isDestroyEnded: false,
          isUsable: true,
          isDiscarded: false,
        }
        items.push(item)
        return item
      }),
    destroy: item => {
      check(!item.isDestroyed, 'An object is destroyed twice')
      check(!item.isUsed, 'An object is destroyed while a call uses it')
      // The method clear has taken all free objects before it destroys them
      const freeCount = objectPool.availableObjects.length
      check(
        item.isDiscarded || freeCount === 0 || freeCount === heldCountMax,
        'An object is destroyed although the pool can keep it',
      )
      item.isDestroyed = true
      return callSoon(() => {
        // The object exists up to this moment, so the check sees an object that has taken its place too early
        checkObjectPool()
        item.isDestroyEnded = true
      })
    },
  })

  function checkObjectPool(): void {
    const { availableObjects, heldObjects } = objectPool
    const { heldCount } = objectPool.slots
    const used = items.filter(o => o.isUsed)
    const alive = items.filter(o => !o.isDestroyed)
    check(used.length <= heldCount, 'An object is used without a slot')
    check(
      used.every(o => heldObjects!.has(o)),
      'A used object is missing in heldObjects',
    )
    check(
      availableObjects.every(
        o =>
          !o.isUsed && !o.isDestroyed && !o.isDiscarded && !heldObjects!.has(o),
      ),
      'A free object is used, destroyed, discarded, or in heldObjects',
    )
    check(
      availableObjects.length <= heldCountMax &&
        alive.length <= Math.max(heldCountMax, heldCount),
      'There are more objects than slots',
    )
    // An object that is not free has a slot of its own until its destroy has ended. So a new object can take a slot only
    // after the object before it is gone
    check(
      items.filter(o => !o.isDestroyEnded).length <=
        availableObjects.length + heldCount,
      'More objects are in use or being destroyed than slots are held',
    )
  }

  /** Uses the objects of a call for a while. With isChecked, the call has got them from objectPoolUse with isUsable */
  async function useItems(
    given: readonly Item[],
    isChecked: boolean,
  ): Promise<void> {
    given.forEach(o => {
      check(!o.isUsed, 'An object is used by two calls')
      check(!o.isDestroyed, 'An object is used after it has been destroyed')
      check(!o.isDiscarded, 'A call gets an object that had to be destroyed')
      check(
        !isChecked || o.isUsable,
        'objectPoolUse gives func an object that isUsable rejects',
      )
      o.isUsed = true
    })
    checkObjectPool()
    await delay(randomInt(rnd, 0, 4), null, clock)
    given.forEach(o => {
      o.isUsed = false
      if (isOneOf(10)) {
        o.isUsable = false
      }
    })
  }

  /** Makes a random free object unusable, as a server does that closes a connection which nobody uses */
  function spoilFreeItem(): void {
    const free = objectPool.availableObjects
    if (free.length > 0) {
      free[randomInt(rnd, 0, free.length)].isUsable = false
    }
  }

  /**
   * Takes objects by getWait and gives them back by release. The object pool checks no object there, so the call itself
   * ends or swaps a part of the objects that are not usable
   */
  async function callByHand(
    count: number,
    abortSignal: IAbortSignalFast,
  ): Promise<void> {
    let given = await objectPool.getWait(count, null, abortSignal)
    check(given.length === count, 'A call gets a wrong number of objects')
    try {
      const discarded = given.filter(o => !o.isUsable && randomBoolean(rnd))
      if (discarded.length > 0) {
        given = given.filter(o => !discarded.includes(o))
        discarded.forEach(o => {
          o.isDiscarded = true
        })
        if (randomBoolean(rnd)) {
          // After an error of replace, the call holds neither these objects nor their slots
          given.push(...(await objectPool.replace(discarded)))
        } else {
          await objectPool.destroy(discarded)
        }
      }
      await useItems(given, false)
    } finally {
      const end = randomInt(rnd, 0, given.length + 1)
      await Promise.all([
        objectPool.release(given, 0, end),
        objectPool.release(given, end),
      ])
    }
  }

  /** Takes objects by objectPoolUse, which has to swap or destroy each object that isUsable rejects */
  async function callByUse(
    count: number,
    abortSignal: IAbortSignalFast,
  ): Promise<void> {
    await objectPoolUse({
      objectPool,
      count,
      abortSignal,
      isUsable: item => {
        if (!item.isUsable) {
          item.isDiscarded = true
        }
        return item.isUsable
      },
      func: async given => {
        check(given.length === count, 'A call gets a wrong number of objects')
        await useItems(given, true)
        if (isOneOf(10)) {
          throw new ExpectedError('func')
        }
      },
    })
  }

  async function act(abortSignal: IAbortSignalFast): Promise<void> {
    const count = randomInt(rnd, 1, heldCountMax + 2)
    const action = randomInt(rnd, 0, 11)
    if (action === 0) {
      await objectPool.allocate(randomBoolean(rnd) ? count : null)
    } else if (action === 1) {
      await objectPool.clear()
    } else if (action === 2) {
      // Other code can use the same pool
      await poolRunWait({
        pool,
        count,
        func: () => delay(randomInt(rnd, 0, 4), null, clock),
        abortSignal,
      })
    } else if (action === 3) {
      spoilFreeItem()
    } else if (action <= 6) {
      await callByHand(count, abortSignal)
    } else {
      await callByUse(count, abortSignal)
    }
  }

  let endedCount = 0
  async function makeCall(): Promise<void> {
    const abortController = new AbortControllerFast()
    if (isOneOf(5)) {
      clock.time.setTimeout(
        () => {
          abortController.abort(new ExpectedError('abort'))
        },
        randomInt(rnd, 0, 5),
      )
    }
    try {
      await act(abortController.signal)
    } catch (error) {
      check(error instanceof ExpectedError, String(error))
    }
    endedCount++
  }

  for (let i = 0; i < CALLS_COUNT; i++) {
    clock.time.setTimeout(
      () => {
        void makeCall()
      },
      randomInt(rnd, 0, 15),
    )
  }
  await waitClockTimeMock(clock.time)
  check(endedCount === CALLS_COUNT, 'A call never ends')

  void objectPool.clear()
  await waitClockTimeMock(clock.time)
  check(
    items.every(o => o.isDestroyed),
    'An object is left after clear',
  )
  check(
    objectPool.heldObjects!.size === 0 && objectPool.slots.heldCount === 0,
    'Something is held after all calls have ended',
  )
  return failures
}
