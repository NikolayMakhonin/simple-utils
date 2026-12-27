import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { isObservable } from './isObservable'
import { staticObservable } from './staticObservable'
import { Subject } from './Subject'

describe('isObservable perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(value: unknown) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = isObservable
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (target(value)) {
          count++
        }
      }
      return count
    }
  }

  it('isObservable on undefined, a number, a string, an object, an observable, and a subject', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(undefined),
        createRepeatedCall(0),
        createRepeatedCall('value'),
        createRepeatedCall({}),
        createRepeatedCall(staticObservable(1)),
        createRepeatedCall(new Subject()),
      ],
    })
    console.log(
      '[test][isObservable] measured every kind of value' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [792 +/- 140, 3204 +/- 586, 3105 +/- 549, 2871 +/- 512, 1899 +/- 337, 2871 +/- 512]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0, 0 +/- 0]
  })
})
