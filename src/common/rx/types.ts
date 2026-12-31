import type { ValueState } from 'src/common/async/value-state/ValueState'
import type {
  PromiseLikeOrValue,
  PromiseOrValue,
  Unsubscribe,
} from 'src/common/types/common'

/**
 * Tells that the last value of an observable is out of date, and that a new one will come. So code that computes
 * something from several observables can wait until all of them are up to date, and never mixes old values with new ones.
 * It is called in the middle of a change. So it should only take note of it, and neither change an observable nor
 * subscribe to one. Otherwise that call can throw an error about a cycle, although there is none
 */
export type Invalidate = () => void

/** Gets the values of an observable. The code that emits a value can wait for the promise that the listener returns */
export type Listener<T = void> = (event: T) => PromiseLikeOrValue<void>

/** Something that gives values to its listeners */
export interface IObservable<T = void> {
  /**
   * Calls `listener` with each new value until the returned function is called. An observable that has a current value
   * also calls `listener` with this value at once, before subscribe returns.
   * Calls `invalidate` when the last value is out of date and a new one will come. That can happen several times before
   * the new one comes. If `invalidate` is given, the observable can leave out a value that is out of date before
   * `listener` has got it
   */
  subscribe(listener: Listener<T>, invalidate?: null | Invalidate): Unsubscribe
}

/** Something that takes values and passes them on */
export interface IEmitter<T = void> {
  /**
   * Passes the value on. If it returns a promise, the value is still being handled. The promise resolves at the end of
   * that, or rejects with an error of a listener
   */
  emit(event: T): PromiseOrValue<void>
}

/**
 * An observable and an emitter in one object. Its listeners get values of the type `From`, and its method emit takes
 * values of the type `To`. The two differ, for example, in a connection that takes requests and gives answers
 */
export interface ISubject<From = void, To = From>
  extends IObservable<From>, IEmitter<To> {}

/**
 * What a subject does if subscriptions form a cycle, so that a call comes back to the subject before it has ended:
 * - `throw`: The inner call throws an error
 * - `false`: An inner emit or invalidation is ignored. A listener that subscribes while startStopNotifier runs is added
 *   as usual
 * - `emitLast`: Like `false`, but the value of an inner emit becomes the last value until the next emit, although no
 *   listener gets it. A listener that subscribes while startStopNotifier runs gets the last value at once, and
 *   undefined if there is none. So a cycle can start, and each change goes round once. But if several subjects of the
 *   cycle pass it on later, as asynchronous code does, it goes round without an end. A cycle that has started does not
 *   stop by itself, because its subjects are listeners of each other
 */
export type ActionOnCircular = 'emitLast' | 'throw' | false

export type Emit<T> = (value: T) => PromiseOrValue<void>

/** Gets the last value and gives the new one */
export type Updater<T> = (event: T) => T

/** Emits the value that updater makes of the last one */
export type Update<T> = (updater: Updater<T>) => PromiseOrValue<void>

/**
 * Starts whatever gives a subject its values, such as a timer or a subscription to something else. It gives the values
 * to the subject by `emit` and `update`, and tells by `invalidate` that the last one is out of date. After that, the
 * next value counts as the new one. So if an old value comes late, for example from a request, it has to be dropped.
 * The function that it returns ends what it has started
 */
export type StartStopNotifier<T> = (
  emit: Emit<T>,
  update: Update<T>,
  invalidate: Invalidate,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Without void, a function that returns nothing would not fit
) => void | Unsubscribe

/** Like IObservable, but with values and listeners of its own for each id */
export interface IObservableWithId<Id, T = void> {
  subscribe(
    id: Id,
    listener: Listener<T>,
    invalidate?: null | Invalidate,
  ): Unsubscribe
  observable(id: Id): IObservable<T>
}

/** Like IEmitter, but with listeners of its own for each id */
export interface IEmitterWithId<Id, T = void> {
  emit(id: Id, event: T): PromiseOrValue<void>
  /** Calls callback for each id that has a listener */
  forEach(callback: (emitter: IEmitter<T>, id: Id) => void): void
  emitter(id: Id): IEmitter<T>
}

/** Like ISubject, but with values and listeners of its own for each id */
export interface ISubjectWithId<Id, T = void>
  extends IObservableWithId<Id, T>, IEmitterWithId<Id, T> {
  subject(id: Id): ISubject<T>
}

export type ObservableValueState<T> = IObservable<ValueState<T>>

/** The type of the values of the observable T, or never if T is no observable */
export type OfObservable<T> = T extends IObservable<infer U> ? U : never

/** The type of the values of the observable T, or T itself if it is no observable */
export type UnwrapObservable<T> = T extends IObservable<infer U> ? U : T

/** Another name of UnwrapObservable */
export type UnwrapObservableOrValue<T> = UnwrapObservable<T>

export type ObservableOrValue<T = void> = IObservable<T> | T

/**
 * The sources of a Derived: observables, and values that never change. With the first of the two forms, TypeScript
 * takes an array literal for a tuple, so that each source keeps a type of its own
 */
export type Stores =
  | [ObservableOrValue<unknown>, ...ObservableOrValue<unknown>[]]
  | ObservableOrValue<unknown>[]

/** The types of the values that Stores give, in the same order */
export type StoresValues<T> = {
  [K in keyof T]: UnwrapObservable<T[K]>
}

/** Another name of StoresValues */
export type StoresOrValues<T> = StoresValues<T>

/** Like T, but the type of each plain value becomes an observable of this type */
export type Observables<T> = {
  [K in keyof T]: T[K] extends IObservable<unknown> ? T[K] : IObservable<T[K]>
}

/** Computes the value of a Derived from the values of its sources. It must be pure */
export type DerivedFuncSync<S extends Stores, T> = (
  values: StoresValues<S>,
) => T

/**
 * Like DerivedFuncSync, but it gives the value by `emit` or `update`, also later or several times. The function that it
 * returns is called when a source changes, and when the last listener has left. It should end the work then
 */
export type DerivedFuncAsync<S extends Stores, T> = (
  values: StoresValues<S>,
  emit: Emit<T>,
  update: Update<T>,
  invalidate: Invalidate,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Without void, a function that returns nothing would not fit
) => void | Unsubscribe

/** A function that has more than one parameter counts as DerivedFuncAsync */
export type DerivedFunc<S extends Stores, T> =
  DerivedFuncSync<S, T> | DerivedFuncAsync<S, T>

/** Computes a value from another one. It can also return an observable of such values */
export type DerivedOrValueFunc<Value, T> = (
  value: Value,
) => ObservableOrValue<T>

/** Like DerivedOrValueFunc, but it computes the value from the values of several sources */
export type DerivedOrValuesFunc<S extends Stores, T> = (
  values: StoresValues<S>,
) => ObservableOrValue<T>
