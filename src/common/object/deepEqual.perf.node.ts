import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { deepEqual } from './deepEqual'

type Pair = [unknown, unknown]

describe('deepEqual perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100
  // Each measured function compares this many different pairs of values, as the callers pass different values
  const PAIRS_COUNT = 16

  function createRepeatedCall(
    createValue: (index: number) => unknown,
    createOther: (index: number) => unknown = createValue,
  ) {
    const pairs: Pair[] = []
    for (let i = 0; i < PAIRS_COUNT; i++) {
      pairs.push([createValue(i), createOther(i)])
    }
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = deepEqual
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        const pair = pairs[i % PAIRS_COUNT]
        if (target(pair[0], pair[1])) {
          count++
        }
      }
      return count
    }
  }

  // The settings of an app, with an object and an array inside
  function createSettings(index: number) {
    return {
      theme: index % 2 === 0 ? 'dark' : 'light',
      font: { family: `font${index}`, size: index },
      columns: [`name${index}`, `size${index}`],
      isOpened: index % 2 === 0,
    }
  }

  function createNumbers(index: number) {
    return Array.from({ length: 8 }, (_, i) => index + i)
  }

  class Item {
    readonly id: number
    constructor(id: number) {
      this.id = id
    }
  }

  it('deepEqual on numbers, arrays, settings, dates, regular expressions, objects of a class, bytes, and sets', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(index => index),
        // Two numbers that differ, as a search in a list compares them until it finds the value
        createRepeatedCall(
          index => index,
          index => index + 1,
        ),
        createRepeatedCall(createNumbers),
        createRepeatedCall(createSettings),
        // The last property differs
        createRepeatedCall(createSettings, index => ({
          ...createSettings(index),
          isOpened: index % 2 !== 0,
        })),
        createRepeatedCall(index => new Date(index)),
        createRepeatedCall(index => new RegExp(`a${index}`, 'gu')),
        // Two objects of a class that is not built in are never equal
        createRepeatedCall(index => new Item(index)),
        createRepeatedCall(index => new Uint8Array(createNumbers(index))),
        createRepeatedCall(index => new Set(createNumbers(index))),
        // The items are arrays, which are compared pair by pair, because a lookup finds none of them
        createRepeatedCall(
          index => new Set(createNumbers(index).map(o => [o])),
        ),
      ],
    })
    console.log(
      '[test][deepEqual] measured numbers, arrays, settings, dates, regular expressions, objects of a class, bytes, and sets' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [2043 +/- 235, 4986 +/- 586, 13725 +/- 2480, 219273 +/- 31146, 163894 +/- 25933,
    // 21843 +/- 1638, 30552 +/- 2000, 21258 +/- 2331, 53818 +/- 7620, 58782 +/- 7395, 317787 +/- 37179]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 0 +/- 0, 0 +/- 0, 41600 +/- 0, 35200 +/- 0, 0 +/- 0, 4800 +/- 0,
    // 0 +/- 0, 19200 +/- 0, 13600 +/- 0, 281616 +/- 0]
  })
})
