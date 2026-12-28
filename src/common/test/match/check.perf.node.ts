import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { check } from './check'
import {
  matchArray,
  matchArrayIncludes,
  matchArrayItem,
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

  function createRepeatedCallWithMatcher() {
    const target = check
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        target(createUser(i))(matchUser(i))
      }
    }
  }

  // A value that does not match ends the test, so its time does not matter
  it('a value that matches a plain value, a matcher, an object with matchers, the same with new matchers at each call, three matchers of a list, and matchOr', () => {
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
        createRepeatedCallWithMatcher(),
        createRepeatedCall(createList, i => matchArray(createList(i))),
        createRepeatedCall(createList, () => matchArrayItem(null, matchInt())),
        // The item in the middle of the list
        createRepeatedCall(createList, i => matchArrayIncludes([i + 50])),
        createRepeatedCall(
          i => i,
          () => matchOr<unknown>(matchString(), matchInt()),
        ),
      ],
    })
    console.log(
      '[test][check] measured values that match' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [13654 +/- 1142, 18217 +/- 1263, 92434 +/- 4674, 168515 +/- 744, 1829404 +/- 355535,
    // 2157164 +/- 232897, 685022 +/- 27124, 76517 +/- 9709]
    // gc.allocatedBytes.absoluteDiff: [13600 +/- 0, 13600 +/- 0, 61600 +/- 0, 102400 +/- 0, 1040968 +/- 0,
    // 1040872 +/- 0, 571264 +/- 0, 84800 +/- 0]
  })
})
