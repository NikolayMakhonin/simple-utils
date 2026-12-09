import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { checkJsonLike } from './checkJsonLike'

describe('checkJsonLike perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // Each measured function checks this many different values, as the callers check different values
  const VALUES_COUNT = 16

  // The values in the form that the callers get them: the values of parsed JSON
  function createValues(createValue: (index: number) => unknown): unknown[] {
    const values: unknown[] = []
    for (let i = 0; i < VALUES_COUNT; i++) {
      values.push(createValue(i))
    }
    return JSON.parse(JSON.stringify(values)) as unknown[]
  }

  function createRepeatedCall(values: unknown[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = checkJsonLike
    return () => {
      for (let i = 0; i < CALLS_COUNT; i++) {
        target(values[i % VALUES_COUNT], 'caller')
      }
    }
  }

  it('checkJsonLike on texts, numbers, booleans, null, and plain objects of parsed JSON', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(createValues(index => `value${index}`)),
        createRepeatedCall(
          createValues(index => (index % 2 === 0 ? index * 1000 : index / 7)),
        ),
        createRepeatedCall(createValues(index => index % 2 === 0)),
        createRepeatedCall(createValues(() => null)),
        createRepeatedCall(
          createValues(index => ({ id: index, name: `value${index}` })),
        ),
      ],
    })
    console.log(
      '[test][checkJsonLike] measured every kind of value that passes' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [2349 +/- 355, 2826 +/- 393, 2655 +/- 381, 2142 +/- 317, 19899 +/- 1958]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
