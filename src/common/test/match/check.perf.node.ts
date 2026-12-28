import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { check } from './check'
import {
  matchArray,
  matchArrayIncludes,
  matchArrayItem,
  matchArrayLength,
  matchDeep,
  matchInt,
  matchObject,
  matchOr,
  matchString,
} from './matchers/matchers'

describe('check perf', () => {
  // Each call gets another value, as the values in a test differ
  const VALUES_COUNT = 16
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(
    getActual: (index: number) => unknown,
    getExpected: (index: number) => unknown,
  ) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = check
    const actuals: unknown[] = []
    const expecteds: unknown[] = []
    for (let i = 0; i < VALUES_COUNT; i++) {
      actuals.push(getActual(i))
      expecteds.push(getExpected(i))
    }
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        target(actuals[i % VALUES_COUNT])(expecteds[i % VALUES_COUNT])
      }
    }
  }

  function createUser(id: number) {
    return { id, name: `name ${id}` }
  }

  function matchUser(id: number) {
    return matchObject({ id: matchInt({ min: 0 }), name: `name ${id}` })
  }

  function createList(start: number) {
    return Array.from({ length: 100 }, (_, i) => start + i)
  }

  function createRecord(id: number) {
    return { id, tags: ['a', 'b'], address: { city: 'c', zip: null } }
  }

  function createRepeatedCallWithMatcher(
    getActual: (index: number) => unknown,
    getExpected: (index: number) => unknown,
  ) {
    const target = check
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        target(getActual(i))(getExpected(i))
      }
    }
  }

  // A value that does not match ends the test, so its time does not matter
  it('values that match a plain value and different kinds of matchers, some of them created at each call', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(
          i => i,
          i => i,
        ),
        createRepeatedCall(
          i => i,
          () => matchInt({ min: 0 }),
        ),
        createRepeatedCall(createUser, matchUser),
        createRepeatedCallWithMatcher(createUser, matchUser),
        createRepeatedCall(createList, i => matchArray(createList(i))),
        createRepeatedCall(createList, () => matchArrayItem(null, matchInt())),
        // The item in the middle of the list
        createRepeatedCall(createList, i => matchArrayIncludes([i + 50])),
        createRepeatedCall(
          i => i,
          () => matchOr<unknown>(matchString(), matchInt()),
        ),
        createRepeatedCallWithMatcher(
          i => [i],
          () => matchArrayLength({ max: 5 }),
        ),
        createRepeatedCallWithMatcher(createRecord, i =>
          matchDeep(createRecord(i)),
        ),
      ],
    })
    console.log(
      '[test][check] measured values that match' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [15687 +/- 1304, 21681 +/- 3124, 103183 +/- 14805, 201832 +/- 16814, 2246993 +/- 323228,
    // 2330405 +/- 148233, 782404 +/- 62914, 83659 +/- 8638, 180177 +/- 12585, 644871 +/- 9320]
    // gc.allocatedBytes.absoluteDiff: [13600 +/- 0, 13600 +/- 0, 61600 +/- 0, 104800 +/- 0, 1040872 +/- 0,
    // 1040872 +/- 0, 571264 +/- 0, 84800 +/- 0, 115200 +/- 0, 370416 +/- 0]
  })
})
