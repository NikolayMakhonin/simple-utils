import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { formatAny } from './formatAny'
import type { FormatAnyOptions } from './types'

describe('formatAny perf', () => {
  // Each call gets another value, as the values in a log differ
  const VALUES_COUNT = 16
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(
    getValue: (index: number) => unknown,
    options?: null | FormatAnyOptions,
  ) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = formatAny
    const values: unknown[] = []
    for (let i = 0; i < VALUES_COUNT; i++) {
      values.push(getValue(i))
    }
    return () => {
      let length = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        length += target(values[i % VALUES_COUNT], options).length
      }
      return length
    }
  }

  function createArgs(index: number) {
    return {
      count: index,
      name: `variant ${index}`,
      isAsync: index % 2 === 0,
      items: [index, null, { id: index, tags: ['a', 'b'] }],
      date: new Date(index),
    }
  }

  it('each kind of value, the options of a log, a filter, and an own formatter', () => {
    const optionsConsole = { maxDepth: 5, maxItems: 10 }
    const optionsLog = {
      pretty: true,
      maxDepth: 20,
      maxItems: 100,
      maxStringLength: 5000,
    }
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        // A text and an error of a console message
        createRepeatedCall(i => `message ${i}`, optionsConsole),
        createRepeatedCall(
          i => new Error(`message ${i}`, { cause: new Error('cause') }),
          optionsConsole,
        ),
        // The args of a test in a log, and without options
        createRepeatedCall(createArgs, optionsLog),
        createRepeatedCall(createArgs),
        // A filter that leaves out two of the three properties
        createRepeatedCall(i => ({ name: 'a', expected: i, min: i }), {
          maxDepth: 1,
          maxItems: 5,
          filter: path => path[0] !== 'name' && path[0] !== 'expected',
        }),
        // An own text for some of the values
        createRepeatedCall(createArgs, {
          customToString: value => (value instanceof Date ? 'date' : null),
        }),
        // An object that stands in two places, so that both get its id
        createRepeatedCall(i => {
          const shared = { id: i }
          return { a: shared, b: shared }
        }),
        createRepeatedCall(i => Array.from({ length: 100 }, (_, j) => i + j)),
        createRepeatedCall(i => new Map([[i, `value ${i}`]])),
        createRepeatedCall(i => new Set([i, i + 1])),
        // An object of a class inside another object, of which only the name of the class is printed
        createRepeatedCall(i => ({ item: new Item(i) })),
      ],
    })
    console.log(
      '[test][formatAny] measured every kind of value' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [7038 +/- 1472, 443409 +/- 11864, 997568 +/- 15307, 907903 +/- 11953, 165944 +/- 8640,
    // 888726 +/- 6028, 576495 +/- 15449, 2288684 +/- 55120, 189131 +/- 1721, 158592 +/- 5481, 175753 +/- 7298]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 106400 +/- 0, 357240 +/- 0, 274688 +/- 0, 81888 +/- 0, 299488 +/- 0,
    // 225600 +/- 0, 401448 +/- 0, 88800 +/- 0, 71200 +/- 0, 68800 +/- 0]
  })
})

class Item {
  readonly id: number

  constructor(id: number) {
    this.id = id
  }
}
