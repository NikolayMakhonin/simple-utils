import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import {
  AbortControllerReusable,
  type AbortControllerReusableOptions,
} from './AbortControllerReusable'

describe('AbortControllerReusable perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('an abort with and without the option abortSignal, and a subscription', () => {
    // Vitest turns an import into a getter that every read asks, while the bundle reads the class directly
    const Target = AbortControllerReusable
    // The callback counts its calls, so that the engine cannot skip them
    let count = 0
    function callback() {
      count++
    }

    function createAbort(options?: AbortControllerReusableOptions) {
      const abortController = new Target(options)
      abortController.subscribe(callback)
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          abortController.abort('reason')
        }
        return count
      }
    }

    const abortControllerSubscribe = new Target()
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createAbort(),
        createAbort({ abortSignal: new AbortControllerFast().signal }),
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const unsubscribe = abortControllerSubscribe.subscribe(callback)
            unsubscribe()
          }
          return count
        },
      ],
    })
    console.log(
      '[test][AbortControllerReusable] measured an abort and a subscription' +
        `\nresult:\n${inspect(result, { depth: null })}\ncount: ${count}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [26511 +/- 4048, 143970 +/- 13233, 27575 +/- 2660]
    // gc.allocatedBytes.absoluteDiff: [32800 +/- 0, 149360 +/- 0, 15200 +/- 0]
  })
})
