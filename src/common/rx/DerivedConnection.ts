/* eslint-disable max-lines -- The file holds one class, whose methods all work on its private fields. Code of another file cannot read these fields, so no part of the class can move out */
import { throwErrors } from 'src/common/async/throwErrors'
import type { PromiseOrValue, Unsubscribe } from 'src/common/types/common'
import { isObservable } from './isObservable'
import type {
  ActionOnCircular,
  DerivedFunc,
  DerivedFuncAsync,
  DerivedFuncSync,
  Emit,
  Invalidate,
  Stores,
  StoresValues,
  Update,
} from './types'

// How many invalidations the connections have dropped because they were busy. A connection reads it before and after the
// invalidation by which it finds the sources that depend on its derived. If the number has grown meanwhile, this
// invalidation was dropped on one of its ways, so it has not reached all of these sources
let invalidationsDroppedCount = 0

/** What a call of a DerivedFuncAsync has begun. It can go on after this call has returned */
type Computation = {
  /** The function that the call has returned. It ends the computation */
  end: Unsubscribe | null
}

/**
 * The work of a Derived while it has listeners. It subscribes to the sources, calls the function with their values, and
 * passes the results on
 */
export class DerivedConnection<S extends Stores, T> {
  readonly #func: DerivedFunc<S, T>
  readonly #isAsync: boolean
  readonly #emit: Emit<T>
  readonly #update: Update<T>
  readonly #invalidate: Invalidate
  // The indexes of the sources that the derived takes for ones that depend on itself, so it does not wait for them. It
  // is null for `throw`, because a cycle makes the subject of the derived throw then
  readonly #circularSources: Set<number> | null
  // Those of them that the last search has found, or through which an invalidation of the derived has come back since
  readonly #circularSourcesFound: Set<number> | null
  readonly #unsubscribes: Unsubscribe[] = []
  // The last value of each source
  readonly #values: unknown[] = []
  // How many sources have no value yet, or one that is out of date
  #pendingCount = 0
  // Whether the connection is subscribing to the sources, calling the function, or emitting. If a source changes
  // meanwhile, the next call of the function has to wait until that has ended. After the end of the connection, it stays
  // true, so that nothing is computed any more
  #isBusy = true
  // Whether a source has changed while the connection was busy
  #hasChanged = false
  #isEnded = false
  // The present computation of a DerivedFuncAsync. It is null as soon as its result is out of date
  #computation: Computation | null = null
  // Whether the derived is telling its listeners that its value is out of date
  #isInvalidating = false

  constructor(
    func: DerivedFunc<S, T>,
    actionOnCircular: ActionOnCircular,
    // What the subject of the derived gives to its startStopNotifier
    emit: Emit<T>,
    update: Update<T>,
    invalidate: Invalidate,
  ) {
    this.#func = func
    this.#isAsync = func.length > 1
    this.#circularSources = actionOnCircular === 'throw' ? null : new Set()
    this.#circularSourcesFound = this.#circularSources && new Set()
    this.#emit = emit
    this.#update = update
    this.#invalidate = invalidate
  }

  start(sources: S): void {
    try {
      for (let i = 0, len = sources.length; i < len; i++) {
        this.#addSource(sources[i], i)
      }
      this.#isBusy = false
      if (this.#pendingCount > 0) {
        this.#invalidateListeners()
      }
      // The invalidation can have found out that all missing sources depend on the derived. It does not wait for such ones
      if (this.#pendingCount === 0) {
        this.#compute()
      }
    } catch (error) {
      // The subject gets no function that ends the connection
      this.end()
      throw error
    }
  }

  /** If a source or the computation throws when it is ended, the errors are thrown after all of them have been ended */
  end(): void {
    this.#isEnded = true
    this.#isBusy = true
    let errors: unknown[] | null = null
    for (let i = 0, len = this.#unsubscribes.length; i < len; i++) {
      try {
        this.#unsubscribes[i]()
      } catch (error) {
        errors ??= []
        errors.push(error)
      }
    }
    try {
      this.#endComputation()
    } catch (error) {
      errors ??= []
      errors.push(error)
    }
    if (errors) {
      throwErrors(
        errors,
        '[Derived] several sources or the computation failed to end',
      )
    }
  }

  #addSource(source: unknown, index: number): void {
    if (!isObservable(source)) {
      this.#values[index] = source
      return
    }
    let isPending = true
    this.#pendingCount++
    const unsubscribe = source.subscribe(
      value => {
        this.#values[index] = value
        if (isPending) {
          isPending = false
          this.#pendingCount--
        }
        if (this.#isBusy && this.#circularSourcesFound?.has(index)) {
          // The source has changed because the derived has changed. A computation from the new value would change it again,
          // and so on without an end. So only the next computation takes this value.
          // A source that the last search has not found is not left out so. The busy connection that has dropped the
          // search passes no new value on either, so a value that comes from such a source now has another cause, such
          // as a listener of the derived that changes the source, and the derived has to compute again
          return
        }
        this.#endComputation()
        if (this.#isBusy) {
          this.#hasChanged = true
        } else if (this.#pendingCount === 0) {
          this.#compute()
        }
      },
      () => {
        if (this.#isInvalidating) {
          // The invalidation of the derived itself has come back, so this source depends on the derived. The derived must
          // not wait for a new value of it, because the source waits for the derived. It waits only for the first value.
          // The source is marked also before it has given one. Otherwise the derived takes the next invalidation of the
          // source for a change from outside of its cycle, and waits for a value that depends on its own
          this.#circularSources?.add(index)
          this.#circularSourcesFound?.add(index)
          if (isPending && index in this.#values) {
            isPending = false
            this.#pendingCount--
          }
        } else if (this.#circularSources?.has(index)) {
          if (this.#isBusy) {
            // While the derived emits, this comes only from the emission itself. If the listeners learned it, they would take
            // the new value for one that is out of date. So it is dropped here, and the count tells that to a derived
            // that has sent it to find the sources that depend on it
            invalidationsDroppedCount++
          } else {
            this.#invalidateListeners()
          }
        } else {
          if (!isPending) {
            isPending = true
            this.#pendingCount++
          }
          this.#invalidateListeners()
          this.#endComputation()
        }
      },
    )
    this.#unsubscribes.push(unsubscribe)
  }

  /**
   * Calls the function, and again as long as a source has changed meanwhile, also if the function or a listener has
   * thrown. Otherwise the change would be lost, and the listeners would wait for its value. After that, it throws the
   * errors, together with those of before
   */
  #compute(errorsBefore: unknown[] | null = null): void {
    let errors = errorsBefore
    do {
      this.#hasChanged = false
      this.#isBusy = true
      try {
        this.#findCircularSources()
        this.#callFunc()
      } catch (error) {
        errors ??= []
        errors.push(error)
      }
      this.#isBusy = this.#isEnded
    } while (this.#hasToCompute())
    if (errors) {
      throwErrors(errors, '[Derived] several computations in a row failed')
    }
  }

  /** Whether a source has changed while the connection was busy, and all of them are up to date now */
  #hasToCompute(): boolean {
    return this.#hasChanged && this.#pendingCount === 0 && !this.#isBusy
  }

  #findCircularSources(): void {
    const circularSources = this.#circularSources
    const found = this.#circularSourcesFound
    if (circularSources && found) {
      found.clear()
      const droppedCount = invalidationsDroppedCount
      // The invalidation comes back through each source that depends on the derived. #addSource then adds its index
      this.#invalidateListeners()
      // The derived forgets the sources that this invalidation has not found. But a busy connection that has dropped the
      // invalidation hides the sources behind it. An asynchronous function gives its value only later, and until then
      // such a source can tell that its value is out of date. If the derived took it for a source outside of its cycle,
      // it would end the function and wait for the new value of the source, which waits for the value of the function. So
      // with an asynchronous function, the derived forgets nothing if the invalidation was dropped. With a synchronous
      // one, it forgets also then: it waits for such a source, which works there and takes fewer computations
      if (!this.#isAsync || invalidationsDroppedCount === droppedCount) {
        circularSources.clear()
        for (const index of found) {
          circularSources.add(index)
        }
      }
    }
  }

  #invalidateListeners(): void {
    if (!this.#circularSources) {
      this.#invalidate()
      return
    }
    this.#isInvalidating = true
    try {
      this.#invalidate()
    } finally {
      this.#isInvalidating = false
    }
  }

  #callFunc(): void {
    // A copy, because the function can keep the array, for example as its result
    const values = this.#values.slice() as StoresValues<S>
    if (this.#isAsync) {
      this.#callFuncAsync(values)
    } else {
      void this.#emit((this.#func as DerivedFuncSync<S, T>)(values))
    }
  }

  #callFuncAsync(values: StoresValues<S>): void {
    const computation: Computation = { end: null }
    this.#computation = computation
    const end = (this.#func as DerivedFuncAsync<S, T>)(
      values,
      event => this.#emitFrom(computation, this.#emit, event),
      updater => this.#emitFrom(computation, this.#update, updater),
      () => {
        if (this.#computation === computation) {
          this.#invalidateListeners()
        }
      },
    )
    if (end) {
      if (this.#computation === computation) {
        computation.end = end
      } else {
        // While the function ran, a source has changed, or the last listener has left
        end()
      }
    }
  }

  /**
   * Passes what a DerivedFuncAsync gives on to the subject. The parameter `emit` is `emit` or `update` of the subject. If
   * the computation is out of date, it does nothing
   */
  #emitFrom<Value>(
    computation: Computation,
    emit: (value: Value) => PromiseOrValue<void>,
    value: Value,
  ): PromiseOrValue<void> {
    if (this.#computation !== computation) {
      return undefined
    }
    if (this.#isBusy) {
      // The function emits before it returns, so #compute goes on after that
      return emit(value)
    }
    let result: PromiseOrValue<void>
    let errors: unknown[] | null = null
    this.#isBusy = true
    try {
      // The search before the call of the function can have missed a source that was busy itself
      this.#findCircularSources()
      result = emit(value)
    } catch (error) {
      result = undefined
      errors = [error]
    }
    this.#isBusy = this.#isEnded
    if (this.#hasToCompute()) {
      this.#compute(errors)
    } else if (errors) {
      throw errors[0]
    }
    return result
  }

  #endComputation(): void {
    const computation = this.#computation
    if (computation) {
      this.#computation = null
      computation.end?.()
    }
  }
}
