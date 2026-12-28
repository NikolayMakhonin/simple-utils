import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { Cache } from './Cache'
import type { CacheOptions } from './CacheOptions'
import { MemoryStorage } from './MemoryStorage'
import type { CacheStat } from './types'

describe('Cache perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  function createCache(options?: Partial<CacheOptions<string, number>>) {
    return new Cache<string, number>({
      storages: {
        value: new MemoryStorage<string, number>(),
        stat: new MemoryStorage<string, CacheStat>(),
      },
      getSize: { value: () => 1, error: () => 1, stat: () => 0 },
      ...options,
    })
  }

  it('a hit, a value that replaces an expired one, and an addition into a full cache', async () => {
    const keys = Array.from({ length: CALLS_COUNT }, (_, i) => `key ${i}`)
    const cacheHits = createCache()
    const cacheExpired = createCache({ isExpired: () => true })
    // An addition above 100 evicts 10 values, so every tenth addition evicts
    const cacheFull = createCache({ totalSize: [90, 100] })
    let addedCount = 0
    // The test puts the result of each call here, so that the engine cannot skip the work of a call
    let output: unknown = null
    function func(key: string): number {
      return key.length
    }
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await cacheHits.getOrCreate(keys[i], func)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = await cacheExpired.getOrCreate(keys[i], func)
          }
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            addedCount++
            output = await cacheFull.getOrCreate(`key ${addedCount}`, func)
          }
        },
      ],
    })
    console.log(
      '[test][Cache] measured a hit, a value that replaces an expired one, and an addition into a full cache' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [235770 +/- 2541, 631505 +/- 11964, 1508142 +/- 28671]
    // gc.allocatedBytes.absoluteDiff: [298568 +/- 0, 618056 +/- 0, 1441008 +/- 0]
  })
})
