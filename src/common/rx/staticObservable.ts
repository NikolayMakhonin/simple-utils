import { EMPTY_FUNC } from 'src/common/constants'
import type { IObservable } from './types'

/** An observable whose value never changes. Each new listener gets the value at once */
export function staticObservable<T>(value: T): IObservable<T> {
  return {
    subscribe(listener) {
      void listener(value)
      return EMPTY_FUNC
    },
  }
}
