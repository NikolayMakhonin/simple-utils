import { inspect } from 'util'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { calcPerformanceAsync } from 'rdtsc/node'
import { describe, it } from 'vitest'
import { staticObservable } from './staticObservable'
import { Subject } from './Subject'
import { waitObservable } from './waitObservable'

describe('waitObservable perf', () => {
  // The function calcPerformanceAsync adds the time of an await to each measured function. So each measured function
  // makes many calls, beside which this time is small
  const CALLS_COUNT = 100

  it('a value at once without and with a signal, a later value that predicate accepts, and an abort', async () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = waitObservable
    const observable = staticObservable(1)
    const subject = new Subject<number>()
    // A signal that never aborts, to which each call subscribes and from which it unsubscribes
    const { signal } = new AbortControllerFast()
    const promises: Promise<number>[] = []
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(observable)
          }
          await Promise.all(promises)
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(observable, null, signal)
          }
          await Promise.all(promises)
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises[i] = target(subject, value => value === 2, signal)
            void subject.emit(1)
            void subject.emit(2)
          }
          await Promise.all(promises)
        },
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const abortController = new AbortControllerFast()
            promises[i] = target(subject, null, abortController.signal)
            abortController.abort('reason')
          }
          await Promise.allSettled(promises)
        },
      ],
    })
    console.log(
      '[test][waitObservable] measured a value at once, a later value, and an abort' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [31520 +/- 568, 31475 +/- 644, 111855 +/- 3240, 425013 +/- 7156]
    // gc.allocatedBytes.absoluteDiff: [76800 +/- 0, 76816 +/- 0, 108048 +/- 0, 164824 +/- 0]
  })
})
