import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { SubjectWithId } from './SubjectWithId'

describe('SubjectWithId perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('emit to ids with and without a listener, and a subscription to ids with and without another listener', () => {
    // Vitest turns an import into a getter that every read asks, while the bundle reads the class directly
    const Target = SubjectWithId
    // The listener adds up what it gets, so that the engine cannot skip a call of it
    let sum = 0
    function listener(value: number) {
      sum += value
    }

    const subject = new Target<number, number>({ getLastEvent: id => id })
    for (let i = 0; i < CALLS_COUNT; i++) {
      subject.subscribe(i, listener)
    }

    function createEmit(idFirst: number) {
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          void subject.emit(idFirst + i, i)
        }
        return sum
      }
    }

    function createSubscribe(idFirst: number) {
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          const unsubscribe = subject.subscribe(idFirst + i, listener)
          unsubscribe()
        }
        return sum
      }
    }

    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createEmit(0),
        createEmit(CALLS_COUNT),
        createSubscribe(0),
        createSubscribe(CALLS_COUNT),
      ],
    })
    console.log(
      '[test][SubjectWithId] measured emits and subscriptions of ids with and without a listener' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [11221 +/- 454, 1800 +/- 205, 18230 +/- 266, 58718 +/- 8526]
    // gc.allocatedBytes.absoluteDiff: [533 +/- 2293, 0 +/- 0, 20533 +/- 2293, 78133 +/- 2293]
  })
})
