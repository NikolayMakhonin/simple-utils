import { assert, describe, expect, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { type IPool, Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { Pools } from 'src/common/async/pool/Pools'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { isNotNullish } from 'src/common/object/isNullish'
import { Random, randomInt } from 'src/common/random'
import { ClockMock, type IClock } from 'src/common/time/clock'
import { ClockTimeMock } from 'src/common/time/clock-time'
import { TimeLimitPool } from './TimeLimitPool'

/** What makes up a TimeLimitPool */
type Limit = {
  time: number
  /** How many slots it has */
  size: number
}

/** The start of the function of a call, by the index of the call and the milliseconds from the start of the test */
type Start = {
  index: number
  time: number
}

type Args = {
  limit1: Limit
  limit2: Limit | null
  limit3: Limit | null
  /** The calls hold from 1 to countMax slots */
  countMax: number
  /** Decides everything else about the calls */
  callsSeed: number
}

describe('TimeLimitPool', () => {
  const testVariants = createTestVariants(
    async ({ limit1, limit2, limit3, countMax, callsSeed }: Args) => {
      const limits = [limit1, limit2, limit3].filter(isNotNullish)
      const calls = generateCalls(countMax, callsSeed)
      const starts = await runCalls(limits, calls)
      assert.deepStrictEqual(starts, calcStarts(limits, calls))
    },
  )

  it('each call starts in its turn, and as soon as every limit has room for it', async () => {
    const limits = [0, 1, 5].flatMap(time =>
      [1, 3].map(size => ({ time, size })),
    )
    const { iterations } = await testVariants({
      limit1: limits,
      limit2: [null, ...limits],
      limit3: ({ limit2 }) => (limit2 ? [null, ...limits] : [null]),
      countMax: [1, 4],
      callsSeed: Array.from({ length: 10 }, (_, i) => i),
    })()
    // 6 x (1 + 6 x 7) = 258 sets of limits, each with 20 sets of calls
    expect(iterations).toBe(5160)
  })
})

/** A call of poolRunWait */
type Call = {
  /** Milliseconds from the start of the test until the test makes the call */
  timeCall: number
  /** How many milliseconds its function runs */
  duration: number
  count: number
  priority: number
}

/** Gives the calls in the order in which the test makes them */
function generateCalls(countMax: number, seed: number): Call[] {
  const rnd = new Random(seed)
  const calls = Array.from({ length: 10 }, () => ({
    timeCall: randomInt(rnd, 0, 6),
    duration: randomInt(rnd, 0, 4),
    count: randomInt(rnd, 1, countMax + 1),
    priority: randomInt(rnd, 0, 3),
  }))
  return calls.sort((a, b) =>
    a.timeCall > b.timeCall ? 1 : a.timeCall < b.timeCall ? -1 : 0,
  )
}

/** A pool with the first limit alone, or Pools of it and of such a pool with the other limits */
function createPool([{ time, size }, ...rest]: Limit[], clock: IClock): IPool {
  const pool = new TimeLimitPool({ pool: new Pool(size), time, clock })
  return rest.length > 0 ? new Pools(pool, createPool(rest, clock)) : pool
}

/** Makes the calls with a pool that has these limits, and gives their starts in the order in which they happen */
async function runCalls(limits: Limit[], calls: Call[]): Promise<Start[]> {
  const clock = new ClockMock()
  const timeOrigin = clock.time.value()
  const pool = createPool(limits, clock)
  const starts: Start[] = []
  calls.forEach(({ timeCall, duration, count, priority }, index) => {
    clock.time.setTimeout(() => {
      void poolRunWait({
        pool,
        count,
        priority: priorityCreate(priority),
        func: () => {
          starts.push({ index, time: clock.time.value() - timeOrigin })
          // With the duration 0, the function gives no promise
          return duration > 0 ? delay(duration, null, clock) : undefined
        },
      })
    }, timeCall)
  })
  await waitClockTimeMock(clock.time)
  assert.strictEqual(pool.heldCount, 0)
  return starts
}

/**
 * Computes the starts that runCalls should give, by the timers that runCalls and the pools set. Timers that are due at
 * the same time run in the order in which they were set, and the calls that can start after a timer start before the
 * next timer runs, as they do in a browser and in Node.js.
 * The calls take turns. A turn goes to the call with the smallest priority of those that wait when the call before it
 * has started, and among equal priorities to the one that was made first. The call with the turn starts as soon as every
 * limit has room for it
 */
function calcStarts(limits: Limit[], calls: Call[]): Start[] {
  const starts: Start[] = []
  const clockTime = new ClockTimeMock()
  const timeOrigin = clockTime.value()
  /** How many slots of each limit are held */
  const heldCounts = limits.map(() => 0)
  /** The calls that wait for their turn, in the order in which they were made */
  const waiting: number[] = []
  /** The call whose turn has come, while it waits for room */
  let turn: number | null = null

  /** Gives back the slots of a call whose function has ended. Each slot stays held for the time of its limit */
  function release(index: number) {
    limits.forEach(({ time }, i) => {
      function releaseLimit() {
        heldCounts[i] -= calls[index].count
      }
      // For the time 0, TimeLimitPool sets no timer
      if (time > 0) {
        clockTime.setTimeout(releaseLimit, time)
      } else {
        releaseLimit()
      }
    })
  }

  /** Takes out of `waiting` the call with the smallest priority, and among equal priorities the one that was made first */
  function takeNextCall(): number {
    let first = 0
    for (let i = 1; i < waiting.length; i++) {
      if (calls[waiting[i]].priority < calls[waiting[first]].priority) {
        first = i
      }
    }
    return waiting.splice(first, 1)[0]
  }

  /** Starts the calls one by one, until the call with the turn has to wait for room, or no call waits */
  function startCalls() {
    while (true) {
      if (turn == null) {
        if (waiting.length === 0) {
          return
        }
        turn = takeNextCall()
      }
      const index = turn
      const { count, duration } = calls[index]
      // An empty pool can hold any count
      const hasRoom = limits.every(
        ({ size }, i) => heldCounts[i] === 0 || heldCounts[i] + count <= size,
      )
      if (!hasRoom) {
        return
      }
      turn = null
      limits.forEach((_, i) => {
        heldCounts[i] += count
      })
      starts.push({ index, time: clockTime.value() - timeOrigin })
      // With the duration 0, the function of runCalls ends at once
      if (duration > 0) {
        clockTime.setTimeout(() => {
          release(index)
        }, duration)
      } else {
        release(index)
      }
    }
  }

  calls.forEach(({ timeCall }, index) => {
    clockTime.setTimeout(() => {
      waiting.push(index)
    }, timeCall)
  })
  while (clockTime.queueSize > 0) {
    clockTime.runNextTimer()
    startCalls()
  }
  return starts
}
