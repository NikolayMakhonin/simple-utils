import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { abortSignalToPromise } from './abortSignalToPromise'

describe('abortSignalToPromise perf', () => {
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100
  // A constant options object, as code on a hot path passes, so that no call allocates one
  const OPTIONS_DONT_THROW = { dontThrow: true }

  function ignore() {}

  it('a null signal, an aborted signal with and without dontThrow, and a signal that is not aborted yet', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = abortSignalToPromise
    const abortControllerAborted = new AbortControllerFast()
    abortControllerAborted.abort(new Error('reason'))
    const signalAborted = abortControllerAborted.signal
    // The callers keep each promise until it settles, and each controller while they wait for its abort
    const promises: Promise<void>[] = []
    const abortControllers: AbortControllerFast[] = []
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(null)
          }
          return promises
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(signalAborted, OPTIONS_DONT_THROW)
          }
          return promises
        },
        // A rejection needs a handler, which the await of a caller gives, so this case measures one with it
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(signalAborted).then(undefined, ignore)
          }
          return promises
        },
        // A signal that is not aborted keeps the callback of each call, so each call gets a new controller, and the
        // cost of a call is the difference from the function that only creates the controllers
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            abortControllers[i] = new AbortControllerFast()
          }
          return abortControllers
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const abortController = new AbortControllerFast()
            abortControllers[i] = abortController
            promises[i] = target(abortController.signal)
          }
          return promises
        },
      ],
    })
    console.log(
      '[test][abortSignalToPromise] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [17110 +/- 1456, 30479 +/- 2299, 272799 +/- 5485, 6059 +/- 439, 50421 +/- 3770]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [26400 +/- 0, 42400 +/- 0, 58400 +/- 0, 8000 +/- 0, 70400 +/- 0]
  })
})
