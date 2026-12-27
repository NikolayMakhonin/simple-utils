import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { EMPTY_FUNC } from 'src/common/constants'
import { Subject } from './Subject'

describe('Subject perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('emit to 1 and to 10 listeners, emit with invalidate, subscriptions without and with a notifier, a new subject', () => {
    // Vitest turns an import into a getter that every read asks, while the bundle reads the class directly
    const Target = Subject
    // The listeners add up what they get, so that the engine cannot skip a call of them
    let sum = 0
    function createListener(weight: number) {
      return (value: number) => {
        sum += value * weight
      }
    }

    function createEmit(
      listenersCount: number,
      invalidate: null | (() => void),
    ) {
      const subject = new Target<number>({ emitLastEvent: true })
      for (let i = 0; i < listenersCount; i++) {
        subject.subscribe(createListener(i), invalidate)
      }
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          void subject.emit(i)
        }
        return sum
      }
    }

    function createSubscribe(subject: Subject<number>) {
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          const unsubscribe = subject.subscribe(createListener(1))
          unsubscribe()
        }
        return sum
      }
    }

    const subjectWithListener = new Target<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    subjectWithListener.subscribe(EMPTY_FUNC)
    const subjectWithNotifier = new Target<number>({
      emitLastEvent: true,
      startStopNotifier: emit => {
        void emit(1)
        return EMPTY_FUNC
      },
    })

    const result = calcPerformance({
      time: 7000,
      timeGc: 1000,
      funcs: [
        () => {},
        createEmit(1, null),
        createEmit(10, null),
        createEmit(1, () => {
          sum++
        }),
        createSubscribe(subjectWithListener),
        createSubscribe(subjectWithNotifier),
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const subject = new Target<number>()
            subject.subscribe(createListener(1))
            void subject.emit(i)
          }
          return sum
        },
      ],
    })
    console.log(
      '[test][Subject] measured emits, subscriptions, and new subjects' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [9702 +/- 1737, 64986 +/- 13377, 9836 +/- 2159, 26950 +/- 5483, 55991 +/- 10298,
    // 29637 +/- 1709]
    // gc.allocatedBytes.absoluteDiff: [1600 +/- 0, 16000 +/- 0, 3200 +/- 0, 26400 +/- 0, 37600 +/- 0, 53067 +/- 14907]
  })
})
