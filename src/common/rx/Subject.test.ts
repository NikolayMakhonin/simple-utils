import { describe, expect, it } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { toPromise } from 'src/common/async/promise/toPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { get } from './get'
import { Subject, type SubjectOptions } from './Subject'
import type { ActionOnCircular, Invalidate } from './types'

describe('Subject', () => {
  it('base', () => {
    const subject = new Subject<number>({ emitLastEvent: true })
    const results: number[] = []
    const unsubscribe = subject.subscribe(o => {
      results.push(o)
    })
    expect(results).toEqual([])

    void subject.emit(1)
    expect(results).toEqual([1])

    const resultsLate: number[] = []
    const unsubscribeLate = subject.subscribe(o => {
      resultsLate.push(o)
    })
    expect(resultsLate).toEqual([1])

    void subject.emit(2)
    expect(results).toEqual([1, 2])
    expect(resultsLate).toEqual([1, 2])

    unsubscribe()
    unsubscribeLate()
    void subject.emit(3)
    expect(results).toEqual([1, 2])
    expect(resultsLate).toEqual([1, 2])
  })

  it('passes each value on as it is, also undefined and null', () => {
    function test(value: unknown) {
      const subject = new Subject<unknown>({ emitLastEvent: true })
      const values: unknown[] = []
      function subscribe() {
        subject.subscribe(o => {
          values.push(o)
        })
      }
      subscribe()
      void subject.emit(value)
      // The new listener gets it at once
      subscribe()
      expect(values).toHaveLength(2)
      expect(values.every(o => o === value)).toBe(true)
    }
    test(undefined)
    test(null)
    test(0)
    test({})
  })

  it('invalidate', () => {
    const subject = new Subject<number>()
    const events: string[] = []
    const unsubscribe = subject.subscribe(
      o => {
        events.push(`value ${o}`)
      },
      () => {
        events.push('invalidate')
      },
    )

    // Emit notifies invalidate callbacks before delivering the value
    void subject.emit(1)
    expect(events).toEqual(['invalidate', 'value 1'])

    // Invalidate notifies once until the next emit
    subject.invalidate()
    subject.invalidate()
    expect(events).toEqual(['invalidate', 'value 1', 'invalidate'])

    // Emit always notifies invalidate callbacks before delivering
    void subject.emit(2)
    expect(events).toEqual([
      'invalidate',
      'value 1',
      'invalidate',
      'invalidate',
      'value 2',
    ])

    // Emit of a valid subject invalidates again
    void subject.emit(3)
    expect(events).toEqual([
      'invalidate',
      'value 1',
      'invalidate',
      'invalidate',
      'value 2',
      'invalidate',
      'value 3',
    ])

    unsubscribe()
    void subject.emit(4)
    expect(events).toHaveLength(7)
  })

  it('subscribe while invalidated', () => {
    const subject = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    subject.invalidate()

    const events: string[] = []
    const unsubscribe = subject.subscribe(
      o => {
        events.push(`value ${o}`)
      },
      () => {
        events.push('invalidate')
      },
    )
    // The current value is stale, the subscriber learns it immediately
    expect(events).toEqual(['value 1', 'invalidate'])

    void subject.emit(2)
    expect(events).toEqual(['value 1', 'invalidate', 'invalidate', 'value 2'])

    unsubscribe()
  })

  it('autoClear clears the retained value and stale flag after the last unsubscribe', () => {
    const subject = new Subject<number>({
      emitLastEvent: true,
      autoClear: true,
    })
    const events: string[] = []
    const unsubscribe = subject.subscribe(o => {
      events.push(`value ${o}`)
    })
    void subject.emit(1)
    subject.invalidate()
    expect(subject.hasLast).toBe(true)

    unsubscribe()
    expect(subject.hasLast).toBe(false)

    // A new subscriber receives neither the cleared value nor the cleared stale flag
    const unsubscribeRestarted = subject.subscribe(
      o => {
        events.push(`restarted value ${o}`)
      },
      () => {
        events.push('restarted invalidate')
      },
    )
    expect(events).toEqual(['value 1'])

    void subject.emit(2)
    expect(events).toEqual([
      'value 1',
      'restarted invalidate',
      'restarted value 2',
    ])
    unsubscribeRestarted()
  })

  it('with autoClear, each first listener finds the last value that the options gave', () => {
    function test(hasLast: boolean) {
      const subject = new Subject<number>({
        emitLastEvent: true,
        autoClear: true,
        hasLast,
        last: 1,
      })
      const events: string[] = []
      for (const name of ['first', 'second']) {
        const unsubscribe = subject.subscribe(o => {
          events.push(`${name} ${o}`)
        })
        void subject.update(last => last + 1)
        unsubscribe()
      }
      return events
    }
    expect(test(true)).toEqual(['first 1', 'first 2', 'second 1', 'second 2'])
    expect(test(false)).toEqual(['first 2', 'second 2'])
  })

  it('without emitLastEvent, each new listener gets last until the next emit, and nothing after it', () => {
    for (const autoClear of [false, true]) {
      const subject = new Subject<number>({ hasLast: true, last: 0, autoClear })
      const unsubscribe = subject.subscribe(() => {})
      expect(get(subject)).toBe(0)
      void subject.emit(1)
      expect(get(subject)).toBeUndefined()
      expect(subject.hasLast).toBe(false)
      expect(subject.last).toBeUndefined()
      unsubscribe()
      expect(subject.hasLast).toBe(autoClear)
      expect(get(subject)).toBe(autoClear ? 0 : undefined)
    }
  })

  it('with autoClear, a second call of unsubscribe does not clear what was emitted after the first one', () => {
    const subject = new Subject<number>({
      emitLastEvent: true,
      autoClear: true,
    })
    const unsubscribe = subject.subscribe(() => {})
    unsubscribe()
    void subject.emit(1)
    unsubscribe()
    expect(subject.last).toBe(1)
  })

  it('a listener that is added during an emit gets each value once', () => {
    function test(isAddedByInvalidate: boolean) {
      const subject = new Subject<number>({
        emitLastEvent: true,
        hasLast: true,
        last: 1,
      })
      const events: string[] = []
      let isAdded = false
      function add() {
        if (!isAdded) {
          isAdded = true
          subject.subscribe(o => {
            events.push(`second ${o}`)
          })
        }
      }
      subject.subscribe(
        o => {
          events.push(`first ${o}`)
          if (o === 2) {
            add()
          }
        },
        isAddedByInvalidate ? add : null,
      )
      void subject.emit(2)
      void subject.emit(3)
      return events
    }
    // At the moment of invalidate, the last value is still the old one
    expect(test(true)).toEqual([
      ...['first 1', 'second 1'],
      ...['first 2', 'second 2'],
      ...['first 3', 'second 3'],
    ])
    expect(test(false)).toEqual([
      'first 1',
      ...['first 2', 'second 2'],
      ...['first 3', 'second 3'],
    ])
  })

  it('an event that a listener has made out of date does not reach the listeners after it that have invalidate', () => {
    const subject = new Subject<number>()
    subject.subscribe(value => {
      if (value === 1) {
        subject.invalidate()
      }
    })
    const events: string[] = []
    subject.subscribe(
      o => {
        events.push(`with ${o}`)
      },
      () => {
        events.push('invalidate')
      },
    )
    subject.subscribe(o => {
      events.push(`without ${o}`)
    })
    void subject.emit(1)
    expect(events).toEqual(['invalidate', 'invalidate', 'without 1'])
    void subject.emit(2)
    expect(events.slice(3)).toEqual(['invalidate', 'with 2', 'without 2'])
  })

  it('a listener that is removed during an emit gets nothing more', () => {
    const subject = new Subject<number>()
    const events: string[] = []
    const unsubscribe1 = subject.subscribe(o => {
      events.push(`first ${o}`)
      unsubscribe1()
      unsubscribe2()
    })
    const unsubscribe2 = subject.subscribe(o => {
      events.push(`second ${o}`)
    })
    subject.subscribe(o => {
      events.push(`third ${o}`)
    })
    void subject.emit(1)
    void subject.emit(2)
    expect(events).toEqual(['first 1', 'third 1', 'third 2'])
  })

  describe('startStopNotifier', () => {
    /** Creates a subject whose notifier emits 1 at the start, and lists its starts and stops among the events */
    function createSubject(options?: SubjectOptions<number>) {
      const events: string[] = []
      const subject = new Subject<number>({
        emitLastEvent: true,
        startStopNotifier: emit => {
          events.push('start')
          void emit(1)
          return () => {
            events.push('stop')
          }
        },
        ...options,
      })
      return { subject, events }
    }

    it('starts at the first listener and stops after the last one has left', () => {
      const { subject, events } = createSubject()
      const unsubscribe1 = subject.subscribe(o => {
        events.push(`first ${o}`)
      })
      const unsubscribe2 = subject.subscribe(o => {
        events.push(`second ${o}`)
      })
      unsubscribe1()
      expect(events).toEqual(['start', 'first 1', 'second 1'])
      unsubscribe2()
      expect(events.at(-1)).toBe('stop')
      unsubscribe2()
      expect(events).toHaveLength(4)
      subject.subscribe(() => {})
      expect(events.at(-1)).toBe('start')
    })

    it('can give its values by update too', () => {
      const { subject, events } = createSubject({
        startStopNotifier: (emit, update) => {
          void emit(1)
          void update(last => last + 1)
        },
      })
      subject.subscribe(o => {
        events.push(`value ${o}`)
      })
      expect(events).toEqual(['value 1', 'value 2'])
    })

    it('starts also if the first listener subscribes another one while it gets the last value', () => {
      const { subject, events } = createSubject({ hasLast: true, last: 0 })
      let isInner = false
      subject.subscribe(value => {
        events.push(`outer ${value}`)
        if (!isInner) {
          isInner = true
          subject.subscribe(o => {
            events.push(`inner ${o}`)
          })
        }
      })
      expect(events).toEqual([
        'outer 0',
        'inner 0',
        'start',
        'outer 1',
        'inner 1',
      ])
    })

    it('starts for the listener that the first listener has subscribed before it threw', () => {
      const error = new Error('error')
      function test(options?: SubjectOptions<number>) {
        const { subject, events } = createSubject(options)
        let isInner = false
        expect(() =>
          subject.subscribe(value => {
            events.push(`outer ${value}`)
            if (!isInner) {
              isInner = true
              subject.subscribe(o => {
                events.push(`inner ${o}`)
              })
            }
            throw error
          }),
        ).toThrow(error)
        void subject.emit(2)
        return events
      }
      // The first listener throws at the last value, before the start
      expect(test({ hasLast: true, last: 0 })).toEqual([
        ...['outer 0', 'inner 0'],
        ...['start', 'inner 1', 'inner 2'],
      ])
      // It throws at the value that the start emits, so this start fails, and a second one follows
      expect(test()).toEqual([
        ...['start', 'outer 1', 'inner 1'],
        ...['start', 'inner 1', 'inner 2'],
      ])
    })

    it('a listener can subscribe another one also at a value that the start emits', () => {
      const { subject, events } = createSubject()
      subject.subscribe(value => {
        events.push(`outer ${value}, get ${get(subject)}`)
      })
      void subject.emit(2)
      expect(events).toEqual(['start', 'outer 1, get 1', 'outer 2, get 2'])
    })

    it('starts again if the last listener leaves during an emit and a new one comes', () => {
      const { subject, events } = createSubject()
      const unsubscribe = subject.subscribe(value => {
        events.push(`old ${value}`)
        if (value === 2) {
          unsubscribe()
          for (const name of ['new', 'newer']) {
            subject.subscribe(o => {
              events.push(`${name} ${o}`)
            })
          }
        }
      })
      void subject.emit(2)
      // The emit of 2 goes on after the new start, but it calls none of the new listeners
      expect(events).toEqual([
        ...['start', 'old 1', 'old 2', 'stop'],
        ...['new 2', 'start', 'new 1', 'newer 1'],
      ])
    })

    it('with autoClear, keeps the state if its stop subscribes a listener again', () => {
      const values: number[] = []
      let startsCount = 0
      const subject: Subject<number> = new Subject<number>({
        emitLastEvent: true,
        autoClear: true,
        startStopNotifier: emit => {
          startsCount++
          void emit(startsCount)
          return () => {
            if (startsCount === 1) {
              subject.subscribe(o => {
                values.push(o)
              })
            }
          }
        },
      })
      const unsubscribe = subject.subscribe(o => {
        values.push(o)
      })
      unsubscribe()
      expect(values).toEqual([1, 1, 2])
      expect(subject.last).toBe(2)
    })

    it('with autoClear, clears the state also if its stop throws', () => {
      const error = new Error('error')
      const subject = new Subject<number>({
        emitLastEvent: true,
        autoClear: true,
        startStopNotifier: () => () => {
          throw error
        },
      })
      const unsubscribe = subject.subscribe(() => {})
      void subject.emit(1)
      expect(unsubscribe).toThrow(error)
      expect(subject.hasLast).toBe(false)
    })
  })

  it('emit waits for the promises of the listeners', async () => {
    const subject = new Subject<number>()
    expect(subject.emit(1)).toBeUndefined()
    subject.subscribe(() => {})
    expect(subject.emit(1)).toBeUndefined()

    const promises = [new ManualPromise(), new ManualPromise()]
    promises.forEach(o => {
      subject.subscribe(() => o.promise)
    })
    let isEnded = false
    const result = toPromise(subject.emit(1)).then(value => {
      isEnded = true
      expect(value).toBeUndefined()
    })
    // The next emit does not wait for the one before it
    const error = new Error('error')
    const unsubscribe = subject.subscribe(() => Promise.reject(error))
    await expect(subject.emit(2)).rejects.toBe(error)
    unsubscribe()
    promises[0].resolve()
    await waitMicrotasks()
    expect(isEnded).toBe(false)
    promises[1].resolve()
    await result
  })

  describe('a listener that throws', () => {
    /** Subscribes a listener that adds each value to the list, with its name in front */
    function addListener(
      subject: Subject<number>,
      values: string[],
      name: string,
    ) {
      subject.subscribe(value => {
        values.push(`${name} ${value}`)
      })
    }

    /** Subscribes a listener that throws the error for the value 1 */
    function addListenerFailing(subject: Subject<number>, error: Error) {
      subject.subscribe(value => {
        if (value === 1) {
          throw error
        }
      })
    }

    /** Gives what func throws */
    function getThrown(func: () => unknown): unknown {
      try {
        func()
      } catch (error) {
        return error
      }
      throw new Error('[test] the call threw nothing')
    }

    it('its error goes to the code that emits, after all other listeners have got the event', () => {
      const subject = new Subject<number>()
      const error = new Error('error')
      const values: string[] = []
      addListener(subject, values, 'before')
      addListenerFailing(subject, error)
      addListener(subject, values, 'after')
      expect(getThrown(() => subject.emit(1))).toBe(error)
      expect(values).toEqual(['before 1', 'after 1'])
      void subject.emit(2)
      expect(values.slice(2)).toEqual(['before 2', 'after 2'])
    })

    it('the errors of several listeners come as one AggregateError, in the order of the listeners', () => {
      const subject = new Subject<number>()
      const errors = [new Error('first'), new Error('second')]
      const values: string[] = []
      addListenerFailing(subject, errors[0])
      addListener(subject, values, 'between')
      addListenerFailing(subject, errors[1])
      const thrown = getThrown(() => subject.emit(1))
      expect(thrown).toBeInstanceOf(AggregateError)
      const { errors: thrownErrors } = thrown as AggregateError
      expect(thrownErrors).toHaveLength(2)
      expect(thrownErrors[0]).toBe(errors[0])
      expect(thrownErrors[1]).toBe(errors[1])
      expect(values).toEqual(['between 1'])
    })

    it('an error of invalidate goes to the code that emits after each invalidate has been called, and no listener gets this event', () => {
      const subject = new Subject<number>()
      const error = new Error('error')
      const events: string[] = []
      let hasToThrow = true
      function subscribe(name: string, isFailing: boolean) {
        subject.subscribe(
          value => {
            events.push(`${name} ${value}`)
          },
          () => {
            events.push(`${name} invalidate`)
            if (isFailing && hasToThrow) {
              throw error
            }
          },
        )
      }
      subscribe('first', true)
      subscribe('second', false)
      expect(getThrown(() => subject.emit(1))).toBe(error)
      expect(events).toEqual(['first invalidate', 'second invalidate'])
      hasToThrow = false
      void subject.emit(2)
      expect(events.slice(2)).toEqual([
        'first invalidate',
        'second invalidate',
        'first 2',
        'second 2',
      ])
    })
  })

  it('update', () => {
    const subject = new Subject<number>({ emitLastEvent: true, last: 1 })
    expect(subject.emitLast).toBe(true)
    void subject.update(last => last + 1)
    expect(get(subject)).toBe(2)

    const subjectWithoutLast = new Subject<number>()
    expect(subjectWithoutLast.emitLast).toBe(false)
    expect(() => subjectWithoutLast.update(last => last)).toThrow(
      '[Subject] update available only for subjects with emitLastEvent',
    )
  })

  describe('actionOnCircular', () => {
    it('an emit inside of an emit', () => {
      function test(actionOnCircular: ActionOnCircular | null) {
        const subject = new Subject<number>({ actionOnCircular })
        const values: number[] = []
        subject.subscribe(value => {
          if (value === 1) {
            // A cycle of observables brings the invalidation back before the value
            subject.invalidate()
            void subject.emit(2)
          }
        })
        for (const invalidate of [null, () => {}]) {
          subject.subscribe(value => {
            values.push(value)
          }, invalidate)
        }
        if (actionOnCircular == null || actionOnCircular === 'throw') {
          expect(() => subject.emit(1)).toThrow(
            '[Subject] Circular emit detected',
          )
        } else {
          void subject.emit(1)
        }
        return { values, hasLast: subject.hasLast, last: subject.last }
      }
      const withoutLast = { hasLast: false, last: undefined }
      // The inner emit throws to the first listener, and the outer emit throws this error after it has called the other
      // listeners. The value 1 stays out of date, so of them only the one without invalidate gets it
      expect(test(null)).toEqual({ values: [1], ...withoutLast })
      expect(test('throw')).toEqual({ values: [1], ...withoutLast })
      // Nobody gets the value 2, so both listeners after the first one get the value 1
      expect(test(false)).toEqual({ values: [1, 1], ...withoutLast })
      expect(test('emitLast')).toEqual({
        values: [1, 1],
        hasLast: true,
        last: 2,
      })
    })

    it('without emitLastEvent, the value of an inner emit is the last value only until the next emit', () => {
      const subject = new Subject<number>({ actionOnCircular: 'emitLast' })
      subject.subscribe(value => {
        if (value === 1) {
          void subject.emit(2)
        }
      })
      void subject.emit(1)
      expect(get(subject)).toBe(2)
      void subject.emit(3)
      expect(get(subject)).toBeUndefined()
    })

    it('two subjects that subscribe to each other', () => {
      function test(actionOnCircular: ActionOnCircular) {
        const events: string[] = []
        /** Emits the value of the other subject + 1 */
        function createSubject(
          name: string,
          getOther: () => Subject<number | undefined>,
        ): Subject<number | undefined> {
          return new Subject<number | undefined>({
            emitLastEvent: true,
            actionOnCircular,
            startStopNotifier: emit =>
              getOther().subscribe(value => {
                events.push(`${name} gets ${value}`)
                void emit((value ?? 0) + 1)
              }),
          })
        }
        const subject1 = createSubject('1', () => subject2)
        const subject2 = createSubject('2', () => subject1)
        function subscribe() {
          return subject1.subscribe(value => {
            events.push(`listener gets ${value}`)
          })
        }
        if (actionOnCircular === 'throw') {
          expect(subscribe).toThrow('[Subject] Circular subscription detected')
          expect(subject1.hasListeners || subject2.hasListeners).toBe(false)
        } else {
          subscribe()
        }
        return events
      }
      expect(test('throw')).toEqual([])
      expect(test(false)).toEqual([])
      expect(test('emitLast')).toEqual([
        '2 gets undefined',
        '1 gets 1',
        'listener gets 2',
        '2 gets 2',
      ])
    })
  })

  it('a listener that throws on the last value stays unsubscribed', () => {
    const subject = new Subject<number>({
      emitLastEvent: true,
      hasLast: true,
      last: 1,
    })
    const error = new Error('listener error')
    expect(() =>
      subject.subscribe(() => {
        throw error
      }),
    ).toThrow(error)
    expect(subject.hasListeners).toBe(false)
  })

  it('an invalidation that comes back to the subject while it notifies', () => {
    function test(actionOnCircular: ActionOnCircular) {
      let invalidateSubject: Invalidate = null!
      const subject = new Subject<number>({
        actionOnCircular,
        startStopNotifier: (_emit, _update, invalidate) => {
          invalidateSubject = invalidate
        },
      })
      let invalidateCalls = 0
      // The subscriber passes the invalidation back to the subject, as a cycle of subscriptions does
      const unsubscribe = subject.subscribe(
        () => {},
        () => {
          invalidateCalls++
          invalidateSubject()
        },
      )

      if (actionOnCircular === 'throw') {
        expect(() => invalidateSubject()).toThrow(
          '[Subject] Circular invalidate detected',
        )
        // The subject must not stay in the middle of a notification after the throw
        expect(() => invalidateSubject()).toThrow(
          '[Subject] Circular invalidate detected',
        )
      } else {
        invalidateSubject()
        invalidateSubject()
      }
      expect(invalidateCalls).toBe(2)

      unsubscribe()
    }

    test('throw')
    test('emitLast')
    test(false)
  })
})
