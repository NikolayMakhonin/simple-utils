import type {
  PromiseLikeOrValue,
  PromiseOrValue,
} from 'src/common/types/common'
import { isPromiseLike } from './promise/isPromiseLike'
import { promiseLikeToPromise } from './promise'

// TODO: write doc comments
export interface ILazy<T = void> {
  run(): PromiseOrValue<T>
}

export type LazyOptions<T> = {
  func: () => PromiseLikeOrValue<T>
  /**
   * Keeps the value of func, so that every later run returns it without calling func.
   * Without it, a run calls func again once the previous call has ended
   */
  persistValue?: null | boolean
  /**
   * Keeps the error of func, thrown or rejected, so that every later run fails with it
   * without calling func. Without it, the run after a failed one calls func again
   */
  persistError?: null | boolean
}

// TODO: write doc comments
export class Lazy<T = void> implements ILazy<T> {
  readonly #options: LazyOptions<T>
  #hasValue: boolean = false
  #promiseOrValue: PromiseOrValue<T> | null = null
  #hasError: boolean = false
  #error: unknown = null

  constructor(options: LazyOptions<T>) {
    this.#options = options
  }

  run(): PromiseOrValue<T> {
    if (this.#hasError) {
      throw this.#error
    }
    if (!this.#hasValue) {
      let promiseOrValue: PromiseLikeOrValue<T>
      try {
        promiseOrValue = this.#options.func()
      } catch (error) {
        if (this.#options.persistError) {
          this.#error = error
          this.#hasError = true
        }
        throw error
      }

      const onResolve = (value: T) => {
        // set() during the run replaces the promise of the run, and its value must stay
        if (this.#promiseOrValue === promise) {
          if (!this.#options.persistValue) {
            this.#promiseOrValue = null
            this.#hasValue = false
          } else {
            this.#promiseOrValue = value
          }
        }
        return value
      }
      const onReject = (error: unknown) => {
        // With persistError the rejected promise of the run stays, so every later run returns it.
        // set() during the run replaces that promise, and its value must stay
        if (this.#promiseOrValue === promise && !this.#options.persistError) {
          this.#promiseOrValue = null
          this.#hasValue = false
        }
        throw error
      }

      if (isPromiseLike(promiseOrValue)) {
        promiseOrValue = promiseOrValue.then(onResolve, onReject)
      } else {
        if (!this.#options.persistValue) {
          return promiseOrValue
        }
      }

      const promise = promiseLikeToPromise(promiseOrValue)
      this.#promiseOrValue = promise
      this.#hasValue = true
    }
    return this.#promiseOrValue!
  }

  set(value: PromiseOrValue<T>): void {
    if (!this.#options.persistValue) {
      throw new Error('[Lazy][set] Cannot set value when persistValue is false')
    }
    this.#hasError = false
    this.#error = null
    this.#hasValue = true
    this.#promiseOrValue = value
  }
}

// TODO: write doc comments
export interface ILazyWithId<Id, Result = void> {
  run(id: Id): PromiseOrValue<Result>
}

export type LazyWithIdOptions<Id, Result> = {
  func: (id: Id) => PromiseLikeOrValue<Result>
  /**
   * Keeps the value of func for each id, so that every later run of the id returns it
   * without calling func. Without it, a run calls func again once the previous call has ended
   */
  persistValue?: null | boolean
  /**
   * Keeps the error of func for each id, thrown or rejected, so that every later run of the id
   * fails with it without calling func. Without it, the run after a failed one calls func again
   */
  persistError?: null | boolean
}

// TODO: write doc comments
export class LazyWithId<Id, Result = void> implements ILazyWithId<Id, Result> {
  readonly #options: LazyWithIdOptions<Id, Result>
  #promiseOrValues: Map<Id, PromiseOrValue<Result>> = new Map()
  #errors: Map<Id, unknown> = new Map()

  constructor(options: LazyWithIdOptions<Id, Result>) {
    this.#options = options
  }

  run(id: Id): PromiseOrValue<Result> {
    if (this.#errors.has(id)) {
      throw this.#errors.get(id)
    }
    if (this.#promiseOrValues.has(id)) {
      const promiseOrValue = this.#promiseOrValues.get(id)
      return promiseOrValue!
    }
    let promiseOrValue: PromiseLikeOrValue<Result>
    try {
      promiseOrValue = this.#options.func(id)
    } catch (error) {
      if (this.#options.persistError) {
        this.#errors.set(id, error)
      }
      throw error
    }
    const onResolve = (value: Result) => {
      // set() during the run replaces the promise of the run, and its value must stay
      if (this.#promiseOrValues.get(id) === result) {
        if (!this.#options.persistValue) {
          this.#promiseOrValues.delete(id)
        } else {
          this.#promiseOrValues.set(id, value)
        }
      }
      return value
    }
    const onReject = (error: unknown) => {
      // With persistError the rejected promise of the run stays, so every later run of the id returns it.
      // set() during the run replaces that promise, and its value must stay
      if (
        this.#promiseOrValues.get(id) === result &&
        !this.#options.persistError
      ) {
        this.#promiseOrValues.delete(id)
      }
      throw error
    }

    if (isPromiseLike(promiseOrValue)) {
      promiseOrValue = promiseOrValue.then(onResolve, onReject)
    } else {
      if (!this.#options.persistValue) {
        return promiseOrValue
      }
    }

    const result = promiseLikeToPromise(promiseOrValue)
    this.#promiseOrValues.set(id, result)

    return result
  }

  set(id: Id, value: PromiseOrValue<Result>): void {
    if (!this.#options.persistValue) {
      throw new Error(
        '[LazyWithId][set] Cannot set value when persistValue is false',
      )
    }
    this.#errors.delete(id)
    this.#promiseOrValues.set(id, value)
  }
}

export function toLazyFunc<T>(
  func: () => PromiseLikeOrValue<T>,
): () => PromiseOrValue<T> {
  const lazy = new Lazy({ func, persistValue: true })
  return () => lazy.run()
}
