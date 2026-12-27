import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { EMPTY_FUNC } from 'src/common/constants'
import { get } from './get'
import { Subject } from './Subject'

describe('get perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(subject: Subject<number>) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = get
    return () => {
      let sum = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        sum += target(subject) ?? 0
      }
      return sum
    }
  }

  it('get from a subject with a value, from one without a value, and from one that starts for the call', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(new Subject({ hasLast: true, last: 1 })),
        createRepeatedCall(new Subject()),
        createRepeatedCall(
          new Subject({
            startStopNotifier: emit => {
              void emit(1)
              return EMPTY_FUNC
            },
          }),
        ),
      ],
    })
    console.log(
      '[test][get] measured a subject with and without a value, and one that starts' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [37375 +/- 7053, 37096 +/- 7069, 57359 +/- 8823]
    // gc.allocatedBytes.absoluteDiff: [28800 +/- 0, 28800 +/- 0, 34400 +/- 0]
  })
})
