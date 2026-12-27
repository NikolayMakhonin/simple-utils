import type { IObservable } from './types'

/**
 * Gives the current value of the observable, the one that a new listener gets at once. If a new listener gets none at
 * once, it gives undefined
 */
export function get<T>(observable: IObservable<T>): T | undefined {
  let result: T | undefined
  const unsubscribe = observable.subscribe(value => {
    result = value
  })
  unsubscribe()
  return result
}
