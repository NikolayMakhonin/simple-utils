import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { WeakOrMapFull } from './WeakOrMapFull'

describe('WeakOrMapFull perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // The map holds an object weakly, so the test holds its objects for the whole measurement, during which the forced
  // garbage collections of calcPerformance would otherwise collect them
  const KEY_OBJECT = {}
  const VALUE_OBJECT = {}

  function createRepeatedGet(value: unknown) {
    const map = new WeakOrMapFull<string, unknown>()
    map.set('key', value)
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (map.get('key') != null) {
          count++
        }
      }
      return count
    }
  }

  function createRepeatedHas(value: unknown) {
    const map = new WeakOrMapFull<string, unknown>()
    map.set('key', value)
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (map.has('key')) {
          count++
        }
      }
      return count
    }
  }

  function createRepeatedSet(key: unknown, value: unknown) {
    const map = new WeakOrMapFull<unknown, unknown>()
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        map.set(key, value)
      }
    }
  }

  // A delete repeated alone would find nothing to delete after its first call, so each delete follows a set
  function createRepeatedSetDelete(value: unknown) {
    const map = new WeakOrMapFull<string, unknown>()
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        map.set('key', value)
        if (map.delete('key')) {
          count++
        }
      }
      return count
    }
  }

  it('get, has, set, and delete with an object value and a string value', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedGet(VALUE_OBJECT),
        createRepeatedGet('value'),
        createRepeatedHas(VALUE_OBJECT),
        createRepeatedHas('value'),
        createRepeatedSet('key', VALUE_OBJECT),
        createRepeatedSet(KEY_OBJECT, VALUE_OBJECT),
        createRepeatedSet('key', 'value'),
        createRepeatedSetDelete(VALUE_OBJECT),
        createRepeatedSetDelete('value'),
      ],
    })
    console.log(
      '[test][WeakOrMapFull] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [9954 +/- 838, 4284 +/- 471, 10125 +/- 1252, 7632 +/- 777, 83705 +/- 5345, 91955 +/- 5794, 12231 +/- 1341,
    //  116951 +/- 5226, 33174 +/- 2662]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 8400 +/- 0, 11600 +/- 0, 0 +/- 0, 8400 +/- 0, 0 +/- 0]
    // Best gc.allocatedInOldGenerationBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 7200 +/- 0, 7200 +/- 0, 0 +/- 0, 22400 +/- 0, 15200 +/- 0]
  })
})
