import type { IObservable } from './types'

/** Whether `value` is an observable: an object or a function that has a method named `subscribe` */
export function isObservable(value: unknown): value is IObservable<unknown> {
  return (
    typeof (value as null | undefined | { subscribe?: unknown })?.subscribe ===
    'function'
  )
}
