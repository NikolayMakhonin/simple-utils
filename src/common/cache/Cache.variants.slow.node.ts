/**
 * Makes random calls of a Cache. The storages and the functions of the calls take random times, so the calls and the
 * evictions overlap. The test checks:
 * - A call gives the result of its own func, or without a run of it, the last result that the cache has kept for the key
 * - A func runs only if nothing is kept for its key. If evictions or clear() can remove results, the test cannot know this
 * - The functions of one key never run at the same time
 * - At the end, the storages fit each other and the results of the calls, and totalSize is respected
 *
 * If a check fails, the test runs once more with the same plan and prints each event when it happens. All times are in
 * milliseconds from the start of the test.
 *
 * Example trace after the line with the plan. Here call 1 waits for call 0, which has the same key, and gets its result:
 * [test] call 0: getOrCreate(key 1) at 0
 * [test] call 0: func starts at 0
 * [test] call 1: getOrCreate(key 1) at 2
 * [test] call 0: gives result 0 at 4
 * [test] call 1: gives result 0 at 4
 */
import { describe, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import {
  getRandomSeed,
  Random,
  randomBoolean,
  randomInt,
  randomItem,
} from 'src/common/random'
import { ClockMock } from 'src/common/time/clock'
import type { NumberRange } from 'src/common/types/common'
import { Cache } from './Cache'
import { MemoryStorage } from './MemoryStorage'
import type { CacheStat, IStorageDb } from './types'

export type TestVariantsArgs = {
  seed: number
  keysCount: number
  callsCount: number
  /** The longest pause between two calls. With 0, all calls come at the same time */
  pauseMax: number
  funcDurationMax: number
  storageDurationMax: number
  /** The upper end of totalSize. With 0, the cache has no limit */
  totalSizeMax: number
  /** The age at which a result expires. With 0, nothing expires */
  ageMax: number
  /** Whether functions fail, and whether the cache then keeps their errors */
  errorsMode: 'none' | 'dropped' | 'kept'
  /** Whether there are calls of delete and clear */
  useRemovals: boolean
}

const testVariants = createTestVariants(async (args: TestVariantsArgs) => {
  try {
    await test(args, false)
  } catch (err) {
    try {
      await test(args, true)
    } catch {
      // The error of the re-run is dropped, because the original error is thrown
    }
    throw err
  }
})

// Small against totalSizeMax, so that many values fit, and an eviction has many of them to choose from
const SIZE_MAX = 3

type Call = {
  /** The pause before this call */
  pause: number
  method: 'getOrCreate' | 'delete' | 'clear'
  key: string
  funcDuration: number
  /** What func gives or throws. It is an Error in both cases, so that func can throw it */
  result: Error
  isError: boolean
  /** The size of the result */
  size: number
}

type Plan = {
  calls: Call[]
  totalSize: null | NumberRange
}

function generateMethod(rnd: Random, args: TestVariantsArgs): Call['method'] {
  return args.useRemovals && randomInt(rnd, 0, 4) === 0
    ? randomItem(rnd, ['delete', 'clear'] as const)
    : 'getOrCreate'
}

function generatePlan(rnd: Random, args: TestVariantsArgs): Plan {
  const calls: Call[] = []
  for (let i = 0; i < args.callsCount; i++) {
    calls.push({
      pause: randomInt(rnd, 0, args.pauseMax + 1),
      method: generateMethod(rnd, args),
      key: `key ${randomInt(rnd, 0, args.keysCount)}`,
      funcDuration: randomInt(rnd, 0, args.funcDurationMax + 1),
      result: new Error(`result ${i}`),
      isError: args.errorsMode !== 'none' && randomBoolean(rnd),
      size: randomInt(rnd, 0, SIZE_MAX + 1),
    })
  }
  return {
    calls,
    totalSize:
      args.totalSizeMax > 0
        ? [randomInt(rnd, 0, args.totalSizeMax + 1), args.totalSizeMax]
        : null,
  }
}

/** Gives a storage that works like the given one, but waits before and after each change and before each reading */
function createSlowStorage<Value>(
  storage: MemoryStorage<string, Value>,
  wait: () => Promise<void>,
): IStorageDb<string, Value> {
  return {
    async set(key, value) {
      await wait()
      storage.set(key, value)
      await wait()
    },
    async get(key) {
      await wait()
      return storage.get(key)
    },
    async delete(key) {
      await wait()
      storage.delete(key)
      await wait()
    },
    async getKeys() {
      await wait()
      return storage.getKeys()
    },
    async getEntries() {
      await wait()
      return storage.getEntries()
    },
  }
}

/** What a call of getOrCreate has given or thrown, and what its func has done */
type Actual = {
  result: Error
  isError: boolean
  hasRun: boolean
  /** Whether the func of another call with the same key was still running when this one started */
  isOverlap: boolean
}

/** What the cache has kept for a key according to the calls that have ended */
type Kept = {
  result: Error
  isError: boolean
  dateModified: number
  /** The number of calls that had ended when it was kept */
  index: number
}

async function test(
  args: TestVariantsArgs,
  isLogEnabled: boolean,
): Promise<void> {
  const rnd = new Random(args.seed)
  const { calls, totalSize } = generatePlan(rnd, args)
  const clock = new ClockMock()
  const timeStart = clock.time.value()
  const sizes = new Map(calls.map(o => [o.result, o.size]))
  const storages = {
    value: new MemoryStorage<string, Error>(),
    error: new MemoryStorage<string, Error>(),
    stat: new MemoryStorage<string, CacheStat>(),
  }

  function log(event: string): void {
    if (isLogEnabled) {
      console.log(`[test] ${event} at ${clock.time.value() - timeStart}`)
    }
  }

  function isExpired({ dateModified }: { dateModified: number }): boolean {
    return args.ageMax > 0 && clock.date.value() - dateModified > args.ageMax
  }

  async function waitStorage(): Promise<void> {
    const duration = randomInt(rnd, 0, args.storageDurationMax + 1)
    if (duration > 0) {
      await delay(duration, null, clock)
    }
  }

  const cache = new Cache<string, Error, Error>({
    storages: {
      value: createSlowStorage(storages.value, waitStorage),
      error:
        args.errorsMode === 'kept'
          ? createSlowStorage(storages.error, waitStorage)
          : null,
      stat: createSlowStorage(storages.stat, waitStorage),
    },
    totalSize,
    getSize: {
      value: result => sizes.get(result)!,
      error: result => sizes.get(result)!,
      stat: () => 0,
    },
    isExpired,
    clock,
  })

  const keptByKey = new Map<string, Kept>()
  const keysRunning = new Set<string>()
  let endedCount = 0
  let hasCleared = false

  async function callGetOrCreate(call: Call, name: string): Promise<void> {
    const { key } = call
    const keptAtStart = keptByKey.get(key)
    const wasExpired = keptAtStart != null && isExpired(keptAtStart)
    const actual = await runGetOrCreate(call, name)
    const description = `${name}: ${actual.isError ? 'throws' : 'gives'} ${actual.result.message}`
    log(description)

    check(!actual.isOverlap, `${name}: two functions of ${key} overlap`)
    if (actual.hasRun) {
      checkNewResult(call, actual, description)
      keepResult(call)
      return
    }
    const kept = keptByKey.get(key)
    check(
      kept?.result === actual.result && kept.isError === actual.isError,
      `${description}, but the kept result is ${kept?.result.message}`,
    )
    check(
      kept !== keptAtStart || !wasExpired,
      `${description}, but it was expired at the start of the call`,
    )
  }

  async function runGetOrCreate(
    { key, funcDuration, result, isError }: Call,
    name: string,
  ): Promise<Actual> {
    const actual = { result, isError: false, hasRun: false, isOverlap: false }
    try {
      actual.result = await cache.getOrCreate(key, async () => {
        log(`${name}: func starts`)
        actual.hasRun = true
        actual.isOverlap = keysRunning.has(key)
        keysRunning.add(key)
        await delay(funcDuration, null, clock)
        keysRunning.delete(key)
        if (isError) {
          throw result
        }
        return result
      })
    } catch (error) {
      actual.result = error as Error
      actual.isError = true
    }
    return actual
  }

  /** Checks a call whose func has run */
  function checkNewResult(
    { key, result, isError }: Call,
    actual: Actual,
    description: string,
  ): void {
    check(
      actual.result === result && actual.isError === isError,
      `${description}, but its func does not`,
    )
    const kept = keptByKey.get(key)
    const canBeRemoved = totalSize != null || hasCleared
    check(
      kept == null || isExpired(kept) || canBeRemoved,
      `${description}, but ${kept?.result.message} is still kept`,
    )
  }

  function keepResult({ key, result, isError }: Call): void {
    if (isError && args.errorsMode === 'dropped') {
      keptByKey.delete(key)
      return
    }
    // If the result has been evicted already, no later call can get it
    const dateModified = storages.stat.get(key)?.dateModified ?? 0
    keptByKey.set(key, { result, isError, dateModified, index: endedCount })
  }

  async function callClear(): Promise<void> {
    hasCleared = true
    const indexStart = endedCount
    await cache.clear()
    keptByKey.forEach(({ index }, key) => {
      if (index < indexStart) {
        keptByKey.delete(key)
      }
    })
  }

  async function makeCall(call: Call, index: number): Promise<void> {
    const name = `call ${index}`
    log(`${name}: ${call.method}(${call.method === 'clear' ? '' : call.key})`)
    if (call.method === 'getOrCreate') {
      await callGetOrCreate(call, name)
    } else if (call.method === 'delete') {
      await cache.delete(call.key)
      keptByKey.delete(call.key)
    } else {
      await callClear()
    }
    endedCount++
  }

  async function makeCalls(): Promise<void> {
    const promises: Promise<void>[] = []
    for (let i = 0; i < calls.length; i++) {
      if (calls[i].pause > 0) {
        await delay(calls[i].pause, null, clock)
      }
      promises.push(makeCall(calls[i], i))
    }
    await Promise.all(promises)
  }

  if (isLogEnabled) {
    console.log(
      `[test] plan: ${JSON.stringify({ calls: calls.map(o => ({ ...o, result: o.result.message })), totalSize })}`,
    )
  }
  await waitClockTimeMock(clock.time, makeCalls())
  checkStorages()
  if (totalSize != null) {
    await checkTotalSize(totalSize)
  }

  function checkStorages(): void {
    const keysStat = storages.stat.getKeys()
    checkKeys('the stats', keysStat, [
      ...storages.value.getKeys(),
      ...storages.error.getKeys(),
    ])
    storages.stat.getEntries().forEach(({ size, hasError }, key) => {
      const stored = (hasError ? storages.error : storages.value).get(key)!
      checkEqual(`the size of ${key}`, size, sizes.get(stored))
      checkEqual(
        `the stored result of ${key}`,
        stored.message,
        keptByKey.get(key)?.result.message,
      )
    })
    if (totalSize == null && !hasCleared) {
      checkKeys('the kept results', keysStat, Array.from(keptByKey.keys()))
    }
  }

  function getSizeStored(): number {
    let sum = 0
    storages.stat.getEntries().forEach(({ size }) => {
      sum += size
    })
    return sum
  }

  async function checkTotalSize([min, max]: NumberRange): Promise<void> {
    // The removal of the largest value can have been needed to come below the maximum
    const limit = Math.min(min, max - SIZE_MAX)
    const sizeBefore = getSizeStored()
    const hasEvicted = storages.stat.getKeys().length < keptByKey.size
    if (hasEvicted && !args.useRemovals && args.ageMax === 0) {
      check(
        sizeBefore > limit,
        `the evictions left only ${sizeBefore} with totalSize [${min}, ${max}]`,
      )
    }

    // One more value of the size 1, while no other call is running
    const last = new Error('the last result')
    sizes.set(last, 1)
    await waitClockTimeMock(
      clock.time,
      cache.getOrCreate('last', () => last),
    )
    const sizeAfter = getSizeStored()
    check(
      sizeBefore + 1 <= max
        ? sizeAfter === sizeBefore + 1
        : sizeAfter <= max && sizeAfter > limit,
      `one more value of the size 1 changed the size from ${sizeBefore} to ${sizeAfter} with totalSize [${min}, ${max}]`,
    )
  }
}

function check(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

/** Checks that both lists hold the same keys, in any order */
function checkKeys(name: string, actual: string[], expected: string[]): void {
  function sort(keys: string[]): string[] {
    return [...keys].sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
  }
  checkEqual(`the keys of ${name}`, sort(actual), sort(expected))
}

function checkEqual(name: string, actual: unknown, expected: unknown): void {
  const actualText = JSON.stringify(actual)
  const expectedText = JSON.stringify(expected)
  check(
    actualText === expectedText,
    `${name}: ${actualText}, expected ${expectedText}`,
  )
}

describe('Cache', () => {
  it('variants', async () => {
    await testVariants({
      keysCount: [1, 2, 3, 10, 30],
      callsCount: Array.from({ length: 40 }, (_, i) => i + 1),
      pauseMax: [0, 1, 10],
      funcDurationMax: [0, 5, 20],
      storageDurationMax: [0, 3, 10],
      totalSizeMax: [0, 3, 10, 30],
      ageMax: [0, 10],
      errorsMode: ['none', 'dropped', 'kept'],
      useRemovals: [false, true],
    })({
      limitTime: 60 * 1000,
      parallel: 1,
      cycles: 1e9,
      getSeed: () => getRandomSeed(),
      timeout: 1000,
      findBestError: {
        limitArgOnError: true,
      },
      iterationModes: [
        {
          mode: 'forward',
          limitTests: 100,
        },
        {
          mode: 'random',
          limitTests: 10000,
        },
        {
          mode: 'backward',
          limitTests: 100,
        },
      ],
      saveErrorVariants: {
        dir: 'tmp/test/Cache/variants',
        attemptsPerVariant: 10,
        useToFindBestError: false,
      },
    })
  })
})
