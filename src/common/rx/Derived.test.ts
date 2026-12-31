import { describe, expect, it } from 'vitest'
import { Derived } from './Derived'
import { Subject } from './Subject'
import type { ActionOnCircular, Emit, IObservable, Update } from './types'

function createSource<T>(last: T): Subject<T> {
  return new Subject<T>({ emitLastEvent: true, hasLast: true, last })
}

/** Subscribes to the observable, and gives the list to which each value and each invalidation is added */
function subscribe(observable: IObservable<unknown>) {
  const events: unknown[] = []
  const unsubscribe = observable.subscribe(
    value => {
      events.push(value)
    },
    () => {
      events.push('invalidate')
    },
  )
  return { events, unsubscribe }
}

/** A cycle that begins gives undefined, which counts as 0 */
function max(values: (number | undefined)[]): number {
  return Math.max(...values.map(o => o ?? 0))
}

/** An observable that is created later */
function later(get: () => IObservable<number>): IObservable<number> {
  return { subscribe: (...args) => get().subscribe(...args) }
}

describe('Derived', () => {
  it('computes at the first listener and after each change of a source, until the last listener leaves', () => {
    const source1 = createSource(1)
    const source2 = createSource(10)
    const derived = new Derived(
      [source1, source2, 100],
      ([value1, value2, value3]) => value1 + value2 + value3,
    )
    expect(source1.hasListeners).toBe(false)
    const { events, unsubscribe } = subscribe(derived)
    const second = subscribe(derived)
    // A computed value that equals the last one comes too
    void source1.emit(2)
    void source1.emit(2)
    unsubscribe()
    void source2.emit(20)
    second.unsubscribe()
    expect(source1.hasListeners || source2.hasListeners).toBe(false)
    const values = [events, second.events].map(o =>
      o.filter(event => event !== 'invalidate'),
    )
    expect(values).toEqual([
      [111, 112, 112],
      [111, 112, 112, 122],
    ])
  })

  it('without observables among the sources, computes once', () => {
    expect(subscribe(new Derived([], () => 1)).events).toEqual([
      'invalidate',
      1,
    ])
    const derived = new Derived(
      [1, 'a'],
      ([value1, value2]) => `${value1}${value2}`,
    )
    expect(subscribe(derived).events).toEqual(['invalidate', '1a'])
  })

  it('takes and gives each value as it is, also undefined and null', () => {
    for (const value of [undefined, null, 0, {}]) {
      const derived = new Derived([createSource<unknown>(value)], ([o]) => o)
      const { events } = subscribe(derived)
      expect(events).toHaveLength(2)
      expect(events[1]).toBe(value)
    }
  })

  it('waits until each source has a value that is up to date', () => {
    const source1 = createSource(1)
    const source2 = new Subject<number>()
    source1.invalidate()
    const { events } = subscribe(
      new Derived([source1, source2], (values: number[]) => values.join(' ')),
    )
    void source2.emit(2)
    expect(new Set(events)).toEqual(new Set(['invalidate']))
    void source1.emit(3)
    expect(events.at(-1)).toBe('3 2')
    events.length = 0
    source2.invalidate()
    void source1.emit(4)
    expect(new Set(events)).toEqual(new Set(['invalidate']))
    void source2.emit(5)
    expect(events.at(-1)).toBe('4 5')
  })

  describe('options', () => {
    it('hasLast and last give a value before the first computation, to each first listener', () => {
      const source = new Subject<number>({ emitLastEvent: true })
      const derived = new Derived([source], ([value]) => value, {
        hasLast: true,
        last: 0,
      })
      for (let i = 0; i < 2; i++) {
        const { events, unsubscribe } = subscribe(derived)
        expect(events.slice(0, 2)).toEqual([0, 'invalidate'])
        void source.emit(1)
        expect(events.at(-1)).toBe(1)
        unsubscribe()
      }
    })

    it('dontAutoClear keeps the last value after the last listener has left', () => {
      const source = createSource(1)
      function test(dontAutoClear: boolean) {
        void source.emit(1)
        const derived = new Derived([source], ([value]) => value, {
          dontAutoClear,
        })
        subscribe(derived).unsubscribe()
        void source.emit(2)
        return subscribe(derived).events.filter(o => o !== 'invalidate')
      }
      expect(test(true)).toEqual([1, 2])
      expect(test(false)).toEqual([2])
    })

    it('with dontAutoClear, the kept value counts as out of date until a new one is computed', () => {
      const source = createSource(1)
      const emits: (() => void)[] = []
      const kept = new Derived<[Subject<number>], number>(
        [source],
        ([value], emit) => {
          emits.push(() => {
            void emit(value)
          })
        },
        { dontAutoClear: true },
      )
      const { unsubscribe } = subscribe(kept)
      emits[0]()
      unsubscribe()
      void source.emit(2)
      const { events } = subscribe(
        new Derived([kept, source], (values: number[]) => values.join(' and ')),
      )
      // Nothing is computed from the kept value 1 and the new value 2
      expect(new Set(events)).toEqual(new Set(['invalidate']))
      emits[1]()
      expect(events.at(-1)).toBe('2 and 2')
    })

    it('dontEmitLastEvent gives a new listener no value until the next change', () => {
      const source = createSource(1)
      function test(dontEmitLastEvent: boolean) {
        const derived = new Derived([source], ([value]) => value, {
          dontEmitLastEvent,
        })
        subscribe(derived)
        return subscribe(derived).events
      }
      expect(test(true)).toEqual([])
      expect(test(false)).toEqual([1])
    })

    it('with dontEmitLastEvent, a new listener gets last only until a value is computed', () => {
      const source = new Subject<number>({ emitLastEvent: true })
      const derived = new Derived([source], ([value]) => value, {
        dontEmitLastEvent: true,
        hasLast: true,
        last: 0,
      })
      const { events } = subscribe(derived)
      expect(subscribe(derived).events).toEqual([0, 'invalidate'])
      void source.emit(1)
      expect(events.at(-1)).toBe(1)
      expect(subscribe(derived).events).toEqual([])
    })
  })

  it('the last listener can leave when it learns that its value is out of date', () => {
    const source = createSource(1)
    const derived = new Derived([source], ([value]) => value)
    const values: number[] = []
    const unsubscribe = derived.subscribe(
      value => {
        values.push(value)
      },
      () => {
        if (values.length > 0) {
          unsubscribe()
        }
      },
    )
    void source.emit(2)
    expect(values).toEqual([1])
    expect(source.hasListeners).toBe(false)
  })

  it('computes nothing more if a source changes while the last listener leaves', () => {
    function test(isInsideListener: boolean) {
      const source1 = createSource(1)
      const source2 = createSource(10)
      // Changes source2 when its own listener leaves
      const sourceEnding: IObservable<number> = {
        subscribe(listener) {
          void listener(0)
          return () => {
            void source2.emit(30)
          }
        },
      }
      const computed: string[] = []
      const derived = new Derived(
        [sourceEnding, source1, source2],
        (values: number[]) => {
          computed.push(values.join(' '))
          return values[1]
        },
      )
      const unsubscribe = derived.subscribe(value => {
        if (isInsideListener && value === 2) {
          void source2.emit(20)
          unsubscribe()
        }
      })
      void source1.emit(2)
      unsubscribe()
      return computed
    }
    expect(test(true)).toEqual(['0 1 10', '0 2 10'])
    expect(test(false)).toEqual(['0 1 10', '0 2 10'])
  })

  describe('asynchronous function', () => {
    it('begins anew after each change, and its end is called before that and after the last listener has left', () => {
      const source = createSource(1)
      const log: string[] = []
      const derived = new Derived<[Subject<number>], string>(
        [source],
        ([value], emit, update) => {
          log.push(`begin ${value}`)
          void emit(`emit ${value}`)
          void update(last => `${last}, update ${value}`)
          return () => {
            log.push(`end ${value}`)
          }
        },
      )
      const { events, unsubscribe } = subscribe(derived)
      source.invalidate()
      expect(log).toEqual(['begin 1', 'end 1'])
      void source.emit(2)
      unsubscribe()
      expect(log).toEqual(['begin 1', 'end 1', 'begin 2', 'end 2'])
      expect(events.filter(o => o !== 'invalidate')).toEqual([
        ...['emit 1', 'emit 1, update 1'],
        ...['emit 2', 'emit 2, update 2'],
      ])
    })

    it('begins anew also if the source does not call invalidate', () => {
      let emit!: (value: number) => void
      const source: IObservable<number> = {
        subscribe(listener) {
          emit = value => {
            void listener(value)
          }
          emit(1)
          return () => {}
        },
      }
      const log: string[] = []
      const derived = new Derived<[IObservable<number>], number>(
        [source],
        ([value], _emit) => {
          log.push(`begin ${value}`)
          return () => {
            log.push(`end ${value}`)
          }
        },
      )
      subscribe(derived)
      emit(2)
      expect(log).toEqual(['begin 1', 'end 1', 'begin 2'])
    })

    it('can tell itself that its value is out of date', () => {
      let invalidate!: () => void
      const derived = new Derived<[], number>(
        [],
        (_values, emit, _update, o) => {
          invalidate = o
          void emit(1)
        },
      )
      const { events } = subscribe(derived)
      events.length = 0
      invalidate()
      expect(events).toEqual(['invalidate'])
      // A new listener learns it too
      expect(subscribe(derived).events).toEqual([1, 'invalidate'])
    })

    it('gets the promise of the listeners from emit, at once and later', async () => {
      let emitLater!: Emit<number>
      let promise: unknown
      const derived = new Derived<[], number>([], (_values, emit) => {
        promise = emit(1)
        emitLater = emit
      })
      const error = new Error('error')
      derived.subscribe(() => Promise.reject(error))
      await expect(promise).rejects.toBe(error)
      await expect(emitLater(2)).rejects.toBe(error)
    })

    it('ends at once if the last listener leaves while it still runs', () => {
      const source = createSource(1)
      const log: string[] = []
      const derived = new Derived<[Subject<number>], number>(
        [source],
        ([value], emit) => {
          void emit(value)
          log.push(`begun ${value}`)
          return () => {
            log.push(`end ${value}`)
          }
        },
      )
      const unsubscribe = derived.subscribe(value => {
        if (value === 2) {
          unsubscribe()
        }
      })
      void source.emit(2)
      expect(log).toEqual(['begun 1', 'end 1', 'begun 2', 'end 2'])
      expect(source.hasListeners).toBe(false)
    })

    it('is called again only after it has returned, if a listener changes the source meanwhile', () => {
      const source = createSource(1)
      const log: string[] = []
      const derived = new Derived<[Subject<number>], number>(
        [source],
        ([value], emit) => {
          log.push(`begin ${value}`)
          void emit(value)
          log.push(`return ${value}`)
        },
      )
      derived.subscribe(value => {
        if (value === 1) {
          void source.emit(2)
        }
      })
      expect(log).toEqual(['begin 1', 'return 1', 'begin 2', 'return 2'])
    })

    it('in a cycle with emitLast, a value that it gives later does not lead to another call of it', () => {
      const options = { actionOnCircular: 'emitLast' } as const
      const source = createSource(1)
      const sum: Derived<IObservable<number>[], number> = new Derived<
        IObservable<number>[],
        number
      >(
        [
          source,
          { subscribe: (...args) => copy.subscribe(...args) },
        ] as IObservable<number>[],
        // A cycle that begins gives undefined
        ([value, copied = 0]) => value + copied,
        options,
      )
      const emits: (() => void)[] = []
      const copy = new Derived<[IObservable<number>], number>(
        [sum],
        ([value], emit) => {
          emits.push(() => {
            void emit(value)
          })
        },
        options,
      )
      const values: number[] = []
      sum.subscribe(value => {
        values.push(value)
      })
      for (const value of [10, 100]) {
        void source.emit(value)
        emits.at(-1)!()
      }
      // The sum waits for the first value of the copy, which comes after 10
      expect(values).toEqual([10, 100, 200])
      expect(emits).toHaveLength(2)
    })

    it('in a cycle with emitLast, it can give its first value after another derived of the cycle has computed', () => {
      const options = { actionOnCircular: 'emitLast' } as const
      const source = new Subject<number>({ emitLastEvent: true })
      const emits: (() => void)[] = []
      // The cycles: waiting -> first -> delayed -> waiting, and first -> last -> waiting
      const delayed = new Derived<[IObservable<number>], number>(
        [later(() => first)],
        ([value], emit) => {
          emits.push(() => {
            void emit(value)
          })
        },
        options,
      )
      const last: IObservable<number> = new Derived(
        [later(() => first), source],
        max,
        options,
      )
      const waiting: IObservable<number> = new Derived(
        [delayed, source, last],
        max,
        options,
      )
      const first: IObservable<number> = new Derived(
        [waiting, source],
        max,
        options,
      )
      const { events } = subscribe(waiting)
      // The source gives its value to first, which calls the function of delayed. Then last computes, and tells waiting
      // that its value is out of date, which waiting passes on to first, and first to delayed
      void source.emit(1)
      emits.at(-1)!()
      // Until now, waiting has waited for the first value of delayed
      expect(events.at(-1)).toBe(1)
    })
  })

  it('with emitLast, a derived follows the source also if a source of its own cycle has given it no value when the cycle starts', () => {
    const options = { actionOnCircular: 'emitLast' } as const
    const source = new Subject<number>({ emitLastEvent: true })
    // The second and the third depend on each other. The first depends on the third, which depends on it through the second
    const first: IObservable<number> = new Derived(
      [later(() => third), later(() => fourth)],
      max,
      options,
    )
    const second: IObservable<number> = new Derived(
      [later(() => third), later(() => fourth), first],
      max,
      options,
    )
    const third: IObservable<number> = new Derived(
      [second, source],
      max,
      options,
    )
    const fourth: IObservable<number> = new Derived(
      [source, third],
      max,
      options,
    )
    // The cycles start at the second one, before the source has a value
    subscribe(second)
    const { events } = subscribe(first)
    void source.emit(1)
    expect(events.at(-1)).toBe(1)
    void source.emit(2)
    expect(events.at(-1)).toBe(2)
  })

  it('an error of the function goes to the code that changes the source, and the next change works again', () => {
    const source = createSource(1)
    const error = new Error('error')
    const derived = new Derived([source], ([value]) => {
      if (value === 2) {
        throw error
      }
      return value
    })
    const { events } = subscribe(derived)
    expect(() => source.emit(2)).toThrow(error)
    void source.emit(3)
    expect(events.at(-1)).toBe(3)
  })

  it('an error of the function of one derived does not keep another derived of the same source from the new value', () => {
    const source = createSource(1)
    const other = createSource(10)
    const error = new Error('error')
    const failing = new Derived([source], ([value]) => {
      if (value === 2) {
        throw error
      }
      return value
    })
    const following = new Derived(
      [source, other],
      ([value, valueOther]) => value + valueOther,
    )
    // The source calls the failing derived first
    subscribe(failing)
    const { events } = subscribe(following)
    expect(() => source.emit(2)).toThrow(error)
    expect(events.at(-1)).toBe(12)
    void other.emit(20)
    expect(events.at(-1)).toBe(22)
  })

  it('an error of a listener does not keep the derived from a source that has changed during the same emission', () => {
    const error = new Error('error')
    for (const isLater of [false, true]) {
      const source = createSource(1)
      const other = createSource(10)
      let emitLater!: () => void
      const derived = isLater
        ? new Derived<[Subject<number>, Subject<number>], number>(
            [source, other],
            ([value, valueOther], emit) => {
              emitLater = () => {
                void emit(value + valueOther)
              }
            },
          )
        : new Derived(
            [source, other],
            ([value, valueOther]) => value + valueOther,
          )
      derived.subscribe(value => {
        if (value === 12) {
          void other.emit(20)
          throw error
        }
      })
      const { events } = subscribe(derived)
      if (isLater) {
        void source.emit(2)
        expect(emitLater).toThrow(error)
        emitLater()
      } else {
        expect(() => source.emit(2)).toThrow(error)
      }
      expect(events.at(-1)).toBe(22)
    }
  })

  it('a listener that throws on the first value leaves the sources unsubscribed', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    const derived = new Derived([source], ([value]) => value)
    const error = new Error('listener error')
    expect(() =>
      derived.subscribe(() => {
        throw error
      }),
    ).toThrow(error)
    expect(source.hasListeners).toBe(false)
    // No listener of the derived is left to throw into an emit of the source
    expect(() => source.emit(2)).not.toThrow()
  })

  it('a first listener that subscribes another one and then throws leaves the other one subscribed to the sources', () => {
    const source = createSource(1)
    const derived = new Derived([source], ([value]) => value)
    const error = new Error('listener error')
    const values: number[] = []
    let isInner = false
    expect(() =>
      derived.subscribe(() => {
        if (!isInner) {
          isInner = true
          derived.subscribe(value => {
            values.push(value)
          })
        }
        throw error
      }),
    ).toThrow(error)
    void source.emit(2)
    // The value at its subscription, the same one from the second start of the derived, and the new one
    expect(values).toEqual([1, 1, 2])
  })

  it('if the unsubscription from one source throws, the derived still leaves its other sources and ends its computation', () => {
    const error = new Error('error')
    const sourceFailing: IObservable<number> = {
      subscribe(listener) {
        void listener(0)
        return () => {
          throw error
        }
      },
    }
    const source = createSource(1)
    const log: string[] = []
    const derived = new Derived<[IObservable<number>, Subject<number>], number>(
      [sourceFailing, source],
      (_values, _emit) => () => {
        log.push('end')
      },
    )
    const unsubscribe = derived.subscribe(() => {})
    expect(unsubscribe).toThrow(error)
    expect(source.hasListeners).toBe(false)
    expect(log).toEqual(['end'])
  })

  it('an invalidation that comes back through the inner subscription throws', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 0,
    })
    const constant = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    // The function subscribes to the observable that the value of the source picks and passes
    // its invalidation on; for the value 1 it picks an observable that depends on the derived itself
    const derived: Derived<[Subject<number>], number> = new Derived<
      [Subject<number>],
      number
    >([source], ([value], emit, _update, invalidate) =>
      (value === 0 ? constant : dependent).subscribe(emit, invalidate),
    )
    const dependent = new Derived([derived], ([value]) => value)
    const unsubscribe = derived.subscribe(() => {})

    expect(() => source.emit(1)).toThrow(
      '[Subject] Circular invalidate detected',
    )

    unsubscribe()
  })

  it('a derived that waits for its own first value through another one throws', () => {
    const source = new Subject<number>()
    const derived: Derived<[Subject<number>], number> = new Derived<
      [Subject<number>],
      number
    >([source], (_values, emit, _update, invalidate) =>
      dependent.subscribe(emit, invalidate),
    )
    const dependent = new Derived([derived], (values: number[]) => values[0])
    dependent.subscribe(() => {})
    expect(() => source.emit(1)).toThrow(
      '[Subject] Circular invalidate detected',
    )
  })

  it('an invalidation reaches each listener once, although many ways lead to it', () => {
    const source = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 0,
    })
    let observable: IObservable<number> = source
    // Each step doubles the number of the ways
    for (let i = 0; i < 10; i++) {
      const prev: IObservable<number> = observable
      observable = new Derived(
        [
          new Derived([prev], (values: number[]) => values[0]),
          new Derived([prev], (values: number[]) => values[0]),
        ],
        (values: number[]) => Math.max(...values),
      )
    }
    const events: string[] = []
    observable.subscribe(
      value => {
        events.push(`value ${value}`)
      },
      () => {
        events.push('invalidate')
      },
    )
    expect(events.at(-1)).toBe('value 0')
    events.length = 0
    source.invalidate()
    expect(events).toEqual(['invalidate'])
    events.length = 0
    void source.emit(1)
    // Each of the 31 observables emits once, and before that it invalidates once
    expect(events).toEqual([
      ...Array.from({ length: 31 }, () => 'invalidate'),
      'value 1',
    ])
  })

  it('computes nothing from an old and a new value if a listener changes another source', () => {
    const source1 = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'a1',
    })
    const source2 = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'b1',
    })
    const both = new Derived([source1, source2], (values: string[]) =>
      values.join('+'),
    )
    // This listener comes before the one of the derived below
    both.subscribe(value => {
      if (value === 'a2+b1') {
        void source2.emit('b2')
      }
    })
    const results: string[] = []
    const derived = new Derived([both, source2], (values: string[]) =>
      values.join(' and '),
    )
    derived.subscribe(value => {
      results.push(value)
    })
    void source1.emit('a2')
    expect(results).toEqual(['a1+b1 and b1', 'a2+b2 and b2'])
  })

  it('computes nothing from an old and a new value if a source passes on an old value that is out of date', () => {
    const source = new Subject<string>({
      emitLastEvent: true,
      hasLast: true,
      last: 'a1',
    })
    // Passes the values of the source on later, as something asynchronous does
    let passOn!: () => void
    const delayed = new Subject<string>({
      emitLastEvent: true,
      startStopNotifier: (emit, _update, invalidate) =>
        source.subscribe(value => {
          passOn = () => {
            void emit(value)
          }
        }, invalidate),
    })
    const results: string[] = []
    const derived = new Derived([source, delayed], (values: string[]) =>
      values.join(' and '),
    )
    derived.subscribe(value => {
      results.push(value)
    })
    source.invalidate()
    passOn()
    // The value a1 of the second source counts as up to date until this call
    void source.emit('a2')
    expect(results).toEqual([])
    passOn()
    expect(results).toEqual(['a2 and a2'])
  })

  it('a listener can change a source also at a value that an asynchronous function emits later', () => {
    const source = createSource(1)
    const emits: Emit<string>[] = []
    const derived = new Derived<[Subject<number>], string>(
      [source],
      ([value], emit) => {
        if (value === 1) {
          emits.push(emit)
        } else {
          void emit(`at once ${value}`)
        }
      },
    )
    const values: string[] = []
    derived.subscribe(value => {
      values.push(value)
      if (value === 'later 1') {
        void source.emit(2)
      }
    })
    void emits[0]('later 1')
    expect(values).toEqual(['later 1', 'at once 2'])
  })

  it('drops what an asynchronous function gives after a source has changed or the last listener has left', () => {
    const source = createSource(1)
    const calls: { emit: Emit<string>; update: Update<string> }[] = []
    const derived = new Derived<[Subject<number>], string>(
      [source],
      (_values, emit, update) => {
        calls.push({ emit, update })
      },
      { dontAutoClear: true },
    )
    const { events, unsubscribe } = subscribe(derived)
    void source.emit(2)
    events.length = 0
    void calls[0].emit('old')
    void calls[0].update(() => 'old')
    expect(events).toEqual([])
    void calls[1].emit('new')
    expect(events.at(-1)).toBe('new')
    unsubscribe()
    void calls[1].emit('late')
    expect(subscribe(derived).events).toEqual(['new', 'invalidate'])
  })

  it('a value that the function makes of the array of the values does not change later', () => {
    const source1 = createSource(1)
    const source2 = createSource('a')
    const derived = new Derived([source1, source2], values => values)
    const results: unknown[] = []
    derived.subscribe(value => {
      results.push(value)
    })
    void source1.emit(2)
    void source2.emit('b')
    expect(results).toEqual([
      [1, 'a'],
      [2, 'a'],
      [2, 'b'],
    ])
  })

  it('two derived that depend on each other', () => {
    function test(
      actionOnCircular: ActionOnCircular,
      isSumFirst: boolean,
      isLater: boolean,
    ) {
      const source = createSource(1)
      let emitLater: (() => void) | null = null
      // A cycle that begins gives undefined
      function add([value, sumBefore = 0]: number[]) {
        return value + sumBefore
      }
      function addLater(values: number[], emit: Emit<number>) {
        emitLater = () => {
          void emit(add(values))
        }
      }
      const sum: Derived<IObservable<number>[], number> = new Derived<
        IObservable<number>[],
        number
      >(
        [
          source,
          { subscribe: (...args) => copy.subscribe(...args) },
        ] as IObservable<number>[],
        isLater ? addLater : add,
        { actionOnCircular },
      )
      const copy = new Derived([sum], ([value]) => value, { actionOnCircular })
      const values: number[] = []
      function run() {
        ;(isSumFirst ? sum : copy).subscribe(value => {
          values.push(value)
        })
        emitLater?.()
        for (const value of [10, 100]) {
          void source.emit(value)
          emitLater?.()
        }
      }
      if (actionOnCircular === 'throw') {
        expect(run).toThrow('[Subject] Circular subscription detected')
        expect(source.hasListeners).toBe(false)
      } else {
        run()
      }
      return values
    }
    for (const isSumFirst of [false, true]) {
      for (const isLater of [false, true]) {
        expect(test('throw', isSumFirst, isLater)).toEqual([])
        expect(test(false, isSumFirst, isLater)).toEqual([])
        // Each change goes round once, so the sum adds each value of the source once
        expect(test('emitLast', isSumFirst, isLater)).toEqual([1, 11, 111])
      }
    }
  })

  it('a source that has depended on the derived can change it at any time as soon as it does not depend on it any more', () => {
    const options = { actionOnCircular: 'emitLast' } as const
    const source = createSource(0)
    const other = createSource(10)
    const isCircular = createSource(true)
    // Gives the values of sum or of other
    const selected: Derived<[Subject<boolean>], number> = new Derived<
      [Subject<boolean>],
      number
    >(
      [isCircular],
      ([o], emit, _update, invalidate) =>
        (o ? sum : other).subscribe(emit, invalidate),
      options,
    )
    const sum: Derived<IObservable<number>[], number> = new Derived<
      IObservable<number>[],
      number
    >([source, selected], ([value1, value2 = 0]) => value1 + value2, options)
    const values: number[] = []
    sum.subscribe(value => {
      values.push(value)
      if (value === 11) {
        void other.emit(20)
      }
    })
    void isCircular.emit(false)
    void source.emit(1)
    // The change to 20 comes while sum emits 11
    expect(values).toEqual([0, 10, 11, 21])
  })
})
