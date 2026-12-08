import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { setOwnProperty } from './setOwnProperty'

describe('setOwnProperty perf', () => {
  // The keys of a record of JSON, which the JSON helpers of the library set on a new object when they copy it
  const KEYS = [
    'id',
    'name',
    'type',
    'value',
    'date',
    'items',
    'count',
    'enabled',
  ]
  // A call lasts a few steps of the counter, so each measured function fills many objects
  const OBJECTS_COUNT = 100
  // The callers keep the objects that they fill: the test keeps the last one, so that the engine drops none of them
  let objectLast: Record<string, unknown> = {}

  function createRepeatedFill(keys: string[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = setOwnProperty
    return () => {
      for (let i = 0; i < OBJECTS_COUNT; i++) {
        const obj: Record<string, unknown> = {}
        for (let j = 0, len = keys.length; j < len; j++) {
          target(obj, keys[j], i)
        }
        objectLast = obj
      }
      return objectLast
    }
  }

  it('setOwnProperty filling new objects with the 8 keys of a record, and with the key __proto__', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedFill(KEYS),
        createRepeatedFill(['__proto__']),
      ],
    })
    console.log(
      '[test][setOwnProperty] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [62957 +/- 26622, 124009 +/- 54547]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [16000 +/- 0, 11200 +/- 0]
  })
})
