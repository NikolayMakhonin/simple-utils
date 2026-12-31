import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { EMPTY_FUNC } from 'src/common/constants'
import { Derived } from './Derived'
import { Subject } from './Subject'
import type { IObservable } from './types'

describe('Derived perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('emit through 1 and 5 derived in a row, 1 and 3 diamonds, and an asynchronous function, and a subscription', () => {
    // Vitest turns an import into a getter that every read asks, while the bundle reads the class directly
    const Target = Derived
    // The listener adds up what it gets, so that the engine cannot skip a call of it
    let sum = 0
    function listener(value: number) {
      sum += value
    }

    function createSource() {
      return new Subject<number>({
        emitLastEvent: true,
        hasLast: true,
        last: 1,
      })
    }

    function addOne(source: IObservable<number>): IObservable<number> {
      return new Target([source], (values: number[]) => values[0] + 1)
    }

    function createRow(length: number) {
      const source = createSource()
      let observable: IObservable<number> = source
      for (let i = 0; i < length; i++) {
        observable = addOne(observable)
      }
      return { source, observable }
    }

    /** Each diamond joins two derived of the one before it */
    function createDiamonds(count: number) {
      const source = createSource()
      let observable: IObservable<number> = source
      for (let i = 0; i < count; i++) {
        const prev = observable
        observable = new Target(
          [addOne(prev), addOne(prev)],
          (values: number[]) => values[0] + values[1],
        )
      }
      return { source, observable }
    }

    function createEmit({ source, observable }: ReturnType<typeof createRow>) {
      observable.subscribe(listener)
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          void source.emit(i)
        }
        return sum
      }
    }

    function createAsync() {
      const source = createSource()
      const observable = new Target<[Subject<number>], number>(
        [source],
        ([value], emit) => {
          void emit(value + 1)
          return EMPTY_FUNC
        },
      )
      return { source, observable }
    }

    const { observable: observableToSubscribe } = createRow(1)

    const result = calcPerformance({
      time: 7000,
      timeGc: 1000,
      funcs: [
        () => {},
        createEmit(createRow(1)),
        createEmit(createRow(5)),
        createEmit(createDiamonds(1)),
        createEmit(createDiamonds(3)),
        createEmit(createAsync()),
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const unsubscribe = observableToSubscribe.subscribe(listener)
            unsubscribe()
          }
          return sum
        },
      ],
    })
    console.log(
      '[test][Derived] measured emits through rows and diamonds, and a subscription' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [33936 +/- 1244, 192600 +/- 13438, 103201 +/- 9949, 490980 +/- 19731, 44124 +/- 4599,
    // 146451 +/- 6307]
    // gc.allocatedBytes.absoluteDiff: [5600 +/- 0, 28000 +/- 0, 17600 +/- 0, 52800 +/- 0, 19200 +/- 0, 139200 +/- 0]
  })
})
