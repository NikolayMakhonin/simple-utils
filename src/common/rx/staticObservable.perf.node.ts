import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { staticObservable } from './staticObservable'

describe('staticObservable perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('a new observable with one subscription', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = staticObservable
    // The listener adds up what it gets, so that the engine cannot skip a call of it
    let sum = 0
    function listener(value: number) {
      sum += value
    }
    const result = calcPerformance({
      time: 3000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            target(i).subscribe(listener)()
          }
          return sum
        },
      ],
    })
    console.log(
      '[test][staticObservable] measured a new observable with one subscription' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [6732 +/- 1508]
    // gc.allocatedBytes.absoluteDiff: [14400 +/- 0]
  })
})
