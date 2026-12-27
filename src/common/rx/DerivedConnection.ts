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
  // The indexes of the sources that depend on the derived itself. It is null for `throw`, because a cycle makes the
  // subject of the derived throw then
  readonly #circularSources: Set<number> | null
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

  end(): void {
    this.#isEnded = true
    this.#isBusy = true
    for (let i = 0, len = this.#unsubscribes.length; i < len; i++) {
      this.#unsubscribes[i]()
    }
    this.#endComputation()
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
        if (this.#isBusy && this.#circularSources?.has(index)) {
          // The source has changed because the derived has changed. A computation from the new value would change it again,
          // and so on without an end. So only the next computation takes this value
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
          // not wait for it, because it waits for the derived. But the source has to give a first value
          if (index in this.#values) {
            this.#circularSources?.add(index)
            if (isPending) {
              isPending = false
              this.#pendingCount--
            }
          }
        } else if (this.#circularSources?.has(index)) {
          // While the derived emits, this comes only from the emission itself. If the listeners learned it, they would take
          // the new value for one that is out of date
          if (!this.#isBusy) {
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

  /** Calls the function, and again as long as a source has changed meanwhile */
  #compute(): void {
    do {
      this.#hasChanged = false
      this.#isBusy = true
      try {
        this.#findCircularSources()
        this.#callFunc()
      } finally {
        this.#isBusy = this.#isEnded
      }
    } while (this.#hasToCompute())
  }

  /** Whether a source has changed while the connection was busy, and all of them are up to date now */
  #hasToCompute(): boolean {
    return this.#hasChanged && this.#pendingCount === 0 && !this.#isBusy
  }

  #findCircularSources(): void {
    if (this.#circularSources) {
      this.#circularSources.clear()
      // The invalidation comes back through each source that depends on the derived. #addSource then adds its index
      this.#invalidateListeners()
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
    this.#isBusy = true
    try {
      // The search before the call of the function can have missed a source that was busy itself
      this.#findCircularSources()
      result = emit(value)
    } finally {
      this.#isBusy = this.#isEnded
    }
    if (this.#hasToCompute()) {
      this.#compute()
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
