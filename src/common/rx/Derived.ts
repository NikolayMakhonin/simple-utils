import type { Unsubscribe } from 'src/common/types/common'
import { DerivedConnection } from './DerivedConnection'
import { Subject } from './Subject'
import type {
  ActionOnCircular,
  DerivedFunc,
  DerivedFuncAsync,
  DerivedFuncSync,
  Invalidate,
  IObservable,
  Listener,
  Stores,
} from './types'

export type DerivedOptions<T> = {
  /**
   * Keeps the last value after the last listener has left. The next listener gets this value at once, although it can be
   * out of date, and then the new one
   */
  dontAutoClear?: null | boolean
  /**
   * Does not keep the computed values for new listeners. If others are there already, a new listener gets only the values
   * that are computed after it has come
   */
  dontEmitLastEvent?: null | boolean
  /** Gives the value `last` at once to each listener that comes before a value is computed */
  hasLast?: null | boolean
  /** The last value until one is computed */
  last?: T
  /** What happens if a source depends on the derived itself. The default is `throw` */
  actionOnCircular?: null | ActionOnCircular
}

/**
 * An observable that computes its value from the values of others, its sources. It does so only while it has listeners:
 * when the first one comes, and after each change of a source. The listeners get each result, also one that equals the
 * result before it.
 * The computation waits until each source has given a value. If a source tells by `invalidate` that its value is out of
 * date, the computation waits for the new one. So it never mixes an old value with a new one, for example if two sources
 * depend on the same observable
 */
export class Derived<S extends Stores, T> implements IObservable<T> {
  readonly #subject: Subject<T>

  /* eslint-disable @typescript-eslint/unified-signatures -- With a single signature for both kinds of functions, a lambda with one parameter gets no types */
  // The asynchronous kind has to come before the synchronous one. Otherwise, `emit`, `update`, and `invalidate` get no
  // types in a lambda
  constructor(
    sources: S,
    func: DerivedFuncAsync<S, T>,
    options?: null | DerivedOptions<T>,
  )
  constructor(
    sources: S,
    func: DerivedFuncSync<S, T>,
    options?: null | DerivedOptions<T>,
  )
  // For a function that can be of either kind
  constructor(
    sources: S,
    func: DerivedFunc<S, T>,
    options?: null | DerivedOptions<T>,
  )
  /* eslint-enable @typescript-eslint/unified-signatures */
  constructor(
    sources: S,
    func: DerivedFunc<S, T>,
    options?: null | DerivedOptions<T>,
  ) {
    const actionOnCircular = options?.actionOnCircular ?? 'throw'
    this.#subject = new Subject<T>({
      emitLastEvent: !options?.dontEmitLastEvent,
      hasLast: options?.hasLast,
      last: options?.last,
      actionOnCircular,
      autoClear: !options?.dontAutoClear,
      startStopNotifier: (emit, update, invalidate) => {
        const connection = new DerivedConnection(
          func,
          actionOnCircular,
          emit,
          update,
          invalidate,
        )
        connection.start(sources)
        return () => {
          // From now on, the derived does not follow its sources. If it keeps its value, the next listener has to learn that
          // this value is out of date
          this.#subject.invalidate()
          connection.end()
        }
      },
    })
  }

  subscribe(
    listener: Listener<T>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    return this.#subject.subscribe(listener, invalidate)
  }
}
