/* eslint-disable max-lines -- The file holds one class, whose methods all work on its private fields. Code of another file cannot read these fields, so no part of the class can move out */
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'
import { throwErrors } from 'src/common/async/throwErrors'
import { EMPTY_FUNC } from 'src/common/constants'
import type { PromiseOrValue, Unsubscribe } from 'src/common/types/common'
import type {
  ActionOnCircular,
  Invalidate,
  ISubject,
  Listener,
  StartStopNotifier,
  Updater,
} from './types'

export type SubjectOptions<T> = {
  /** Keeps the last event, and gives it at once to each new listener */
  emitLastEvent?: null | boolean
  /** Runs while there are listeners: it is called for the first one, and its result after the last one has left */
  startStopNotifier?: null | StartStopNotifier<T>
  /** Gives the event `last` to the listeners, although nobody has emitted it */
  hasLast?: null | boolean
  /** The last event until the first emit. After that, the subject has a last event only with emitLastEvent */
  last?: T
  /** The default is `throw` */
  actionOnCircular?: null | ActionOnCircular
  /** Forgets the last event after the last listener has left, and begins again with `hasLast` and `last` */
  autoClear?: null | boolean
}

/**
 * Like an EventEmitter with a single event: each call of emit calls all listeners, also if some of them throw. Their
 * errors are thrown by emit after that: one error as it is, and several as one AggregateError. With its options, it can
 * also keep the last event for new listeners, and run a source of events as long as there are listeners
 */
export class Subject<From = void> implements ISubject<From> {
  readonly #emitLast: boolean
  readonly #startStopNotifier: null | undefined | StartStopNotifier<From>
  readonly #actionOnCircular: ActionOnCircular
  readonly #autoClear: null | undefined | boolean
  readonly #hasLastInitial: boolean
  readonly #lastInitial: From | undefined
  readonly #subscriptions = new Set<Subscription<From>>()
  #hasLast: boolean
  #last: From | undefined
  // What startStopNotifier has returned
  #stop: Unsubscribe | null = null
  #starting = false
  #emitting = false
  // The number of the last emission that has begun to call the listeners
  #emitNumber = 0
  // Whether the last event is out of date. All listeners know it then by invalidate
  #invalidated = false
  #invalidating = false
  // The number of the last invalidation that this subject has passed on to its listeners
  #invalidationNumber = 0

  constructor({
    emitLastEvent,
    startStopNotifier,
    hasLast,
    last,
    actionOnCircular,
    autoClear,
  }: SubjectOptions<From> = {}) {
    this.#emitLast = emitLastEvent ?? false
    this.#startStopNotifier = startStopNotifier
    this.#hasLastInitial = hasLast ?? false
    this.#lastInitial = last
    this.#hasLast = this.#hasLastInitial
    this.#last = last
    this.#actionOnCircular = actionOnCircular ?? 'throw'
    this.#autoClear = autoClear
  }

  get emitLast(): boolean {
    return this.#emitLast
  }

  get hasLast(): boolean {
    return this.#hasLast
  }

  get last(): From | undefined {
    return this.#last
  }

  get hasListeners(): boolean {
    return this.#subscriptions.size > 0
  }

  subscribe(
    listener: Listener<From>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    // While startStopNotifier runs, a subscription comes from a cycle. The exception is one that a listener makes when
    // startStopNotifier emits
    const isCircular = this.#starting && !this.#emitting
    if (isCircular && this.#actionOnCircular === 'throw') {
      throw new Error('[Subject] Circular subscription detected')
    }
    const isFirst = this.#subscriptions.size === 0
    const subscription = {
      listener,
      invalidate,
      emitNumberAdded: this.#emitNumber,
    }
    this.#subscriptions.add(subscription)
    const unsubscribe = () => {
      this.#unsubscribe(subscription)
    }
    try {
      if (
        this.#hasLast ||
        // Without any value, the cycle would never start
        (isCircular && this.#actionOnCircular === 'emitLast')
      ) {
        void listener(this.#last as From)
      }
      if (this.#invalidated) {
        this.#passInvalidation([subscription])
      }
      if (isFirst) {
        this.#start()
      }
    } catch (error) {
      this.#removeFailed(subscription, isFirst, error)
      throw error
    }
    return unsubscribe
  }

  /**
   * Removes a listener that has thrown this error during its subscription, because the caller gets no function to
   * unsubscribe it. If it was the first one and has subscribed others, nothing runs for them: it threw before the start,
   * or the start failed with its error. So the subject starts for them
   */
  #removeFailed(
    subscription: Subscription<From>,
    isFirst: boolean,
    error: unknown,
  ): void {
    this.#unsubscribe(subscription)
    if (isFirst && this.#subscriptions.size > 0) {
      try {
        this.#start()
      } catch (errorOfStart) {
        throwErrors(
          [error, errorOfStart],
          '[Subject] the first listener and the next start failed',
        )
      }
    }
  }

  #start(): void {
    if (!this.#startStopNotifier) {
      return
    }
    this.#starting = true
    try {
      this.#stop =
        this.#startStopNotifier(
          event => this.emit(event),
          updater => this.update(updater),
          () => {
            // Several ways can lead an invalidation to this subject. It is passed on only once, unless it comes back
            // while that happens, because then it comes from a cycle
            if (
              !this.#invalidated ||
              this.#invalidating ||
              this.#invalidationNumber !== invalidationCurrent
            ) {
              this.#invalidateListeners()
            }
          },
        ) ?? null
    } finally {
      this.#starting = false
    }
  }

  #unsubscribe(subscription: Subscription<From>): void {
    if (
      !this.#subscriptions.delete(subscription) ||
      this.#subscriptions.size > 0
    ) {
      return
    }
    // An emission that is still running has nobody left to call, and a new listener can start a new one
    this.#emitting = false
    const stop = this.#stop
    this.#stop = null
    try {
      stop?.()
    } finally {
      // Also if stop throws, because the last listener has left then too. The function stop can have led to a new listener
      if (this.#autoClear && this.#subscriptions.size === 0) {
        this.#hasLast = this.#hasLastInitial
        this.#last = this.#lastInitial
        this.#invalidated = false
      }
    }
  }

  /** Tells the listeners that the last event is out of date and that a new one will come, unless they know it already */
  invalidate(): void {
    if (!this.#invalidated) {
      this.#invalidateListeners()
    }
  }

  #invalidateListeners(): void {
    if (this.#invalidating) {
      if (this.#actionOnCircular === 'throw') {
        throw new Error('[Subject] Circular invalidate detected')
      }
      return
    }
    this.#invalidated = true
    this.#passInvalidation(this.#subscriptions)
  }

  /**
   * Calls `invalidate` of the listeners, as a part of the invalidation that runs now, or as the beginning of a new one.
   * If some of them throw, it throws their errors after all of them have been called
   */
  #passInvalidation(subscriptions: Iterable<Subscription<From>>): void {
    const isOutermost = invalidationCurrent === 0
    if (isOutermost) {
      invalidationsCount++
      invalidationCurrent = invalidationsCount
    }
    this.#invalidating = true
    this.#invalidationNumber = invalidationCurrent
    let errors: unknown[] | null = null
    for (const { invalidate } of subscriptions) {
      if (invalidate) {
        try {
          invalidate()
        } catch (error) {
          errors ??= []
          errors.push(error)
        }
      }
    }
    this.#invalidating = false
    if (isOutermost) {
      invalidationCurrent = 0
    }
    if (errors) {
      throwErrors(errors, '[Subject] invalidate of several listeners failed')
    }
  }

  emit(event: From): PromiseOrValue<void> {
    if (this.#emitting) {
      this.#emitCircular(event)
      return undefined
    }
    let promises: PromiseLike<void>[] | null
    this.#emitting = true
    try {
      // All listeners learn that their value is out of date before the first one gets the new value. One of them can
      // also depend on another observable that gets the new value later. Without the invalidation, it would compute
      // something from the new value and from the old one of that observable. An earlier invalidation is not enough,
      // because that observable can have emitted since
      this.#invalidateListeners()
      this.#invalidated = false
      // Without emitLastEvent, the subject can still hold a value of its options or of an inner emit. After this event,
      // that is not the last value any more
      this.#hasLast = this.#emitLast
      this.#last = this.#emitLast ? event : undefined
      promises = this.#callListeners(event)
    } finally {
      // Before the promises of the listeners settle, so that they do not hold up the next emission
      this.#emitting = false
    }
    return promises ? Promise.all(promises).then(EMPTY_FUNC) : undefined
  }

  #emitCircular(event: From): void {
    if (this.#actionOnCircular === 'throw') {
      throw new Error('[Subject] Circular emit detected')
    }
    // No listener gets this event. So those that the outer emission has not reached yet must not wait for it
    this.#invalidated = false
    if (this.#actionOnCircular === 'emitLast') {
      this.#last = event
      this.#hasLast = true
    }
  }

  /**
   * Gives the promises that listeners have returned, or null if there are none. If listeners throw, it throws their
   * errors after all listeners have been called
   */
  #callListeners(event: From): PromiseLike<void>[] | null {
    let promises: PromiseLike<void>[] | null = null
    let errors: unknown[] | null = null
    this.#emitNumber++
    const emitNumber = this.#emitNumber
    for (const subscription of this.#subscriptions) {
      const { listener, invalidate, emitNumberAdded } = subscription
      // A listener that was added during this emission has got the event as the last one, or already a newer one
      const isAddedLater = emitNumberAdded >= emitNumber
      // A listener before this one can have changed something, so that the event is out of date already. This one knows
      // that by invalidate, and will get the new event
      const isWaiting = this.#invalidated && invalidate != null
      if (isAddedLater || isWaiting) {
        continue
      }
      try {
        const result = listener(event)
        if (isPromiseLike(result)) {
          promises ??= []
          promises.push(result)
        }
      } catch (error) {
        errors ??= []
        errors.push(error)
      }
    }
    if (errors) {
      throwErrors(errors, '[Subject] several listeners failed')
    }
    return promises
  }

  /** Emits what updater makes of the last event. It needs the option emitLastEvent */
  update(updater: Updater<From>): PromiseOrValue<void> {
    if (!this.#emitLast) {
      throw new Error(
        '[Subject] update available only for subjects with emitLastEvent',
      )
    }
    return this.emit(updater(this.#last as From))
  }
}

type Subscription<T> = {
  readonly listener: Listener<T>
  readonly invalidate: null | undefined | Invalidate
  /** The number of the last emission that had begun when the listener was added */
  readonly emitNumberAdded: number
}

// An invalidation goes from one subject through all subjects that depend on it, before the call that has started it
// returns. By its number, each of them passes it on only once, although several ways can lead to it. Without the number,
// one emit through 54 Derived, in 18 steps with two ways each, called the last of them 1048573 times and took 183 ms
let invalidationsCount = 0
// The number of the invalidation that runs now, or 0 if none runs
let invalidationCurrent = 0
