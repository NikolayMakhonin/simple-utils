import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { setFuncName } from './setFuncName'

describe('setFuncName perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // Each new function gets another name, as callers name the functions that they create
  const NAMES_COUNT = 16
  const NAMES = Array.from({ length: NAMES_COUNT }, (_, i) => `name${i}`)

  it('a new function with a name and without one', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = setFuncName
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        // The callers name a function that they have just created, and read its name
        () => {
          let length = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            length += target(() => i, NAMES[i % NAMES_COUNT]).name.length
          }
          return length
        },
        // The same functions without a name, for the cost of their creation alone
        () => {
          let length = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            length += (() => i).name.length
          }
          return length
        },
      ],
    })
    console.log(
      '[test][setFuncName] measured a new function with a name and without one' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [131242 +/- 6463, 5964 +/- 244]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [35240 +/- 0, 9640 +/- 0]
  })
})
