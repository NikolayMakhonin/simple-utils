import {
  AbortControllerFast,
  type IAbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from './combineAbortSignals'
import type {
  IUnsubscribe,
  TAbortReason,
} from '@flemist/abort-controller-fast/dist/lib/contracts'
import { type IObservable, type ISubject, Subject } from 'src/common/rx'

export type AbortControllerReusableOptions = {
  /** Global abort signal */
  abortSignal?: null | IAbortSignalFast
}

/**
 * Reusable abort controller that creates a new abort signal after each abort
 */
export class AbortControllerReusable
  implements IAbortControllerFast, IObservable<TAbortReason>
{
  readonly #options: null | AbortControllerReusableOptions
  // A listener can abort again during the notification of an abort.
  // The Subject cannot deliver the notification of that abort inside the one in progress.
  // With false it skips that notification, while its default action, a throw, would make that abort() throw
  readonly #events: ISubject<TAbortReason> = new Subject({
    actionOnCircular: false,
  })
  #abortController: IAbortControllerFast = null!
  #abortSignal: IAbortSignalFast = null!

  constructor(options?: null | AbortControllerReusableOptions) {
    this.#options = options ?? null
    this.resetAbortController()
  }

  private resetAbortController(): void {
    this.#abortController = new AbortControllerFast()
    this.#abortSignal = combineAbortSignals(
      this.#abortController.signal,
      this.#options?.abortSignal,
    )
    this.#abortSignal.subscribe(reason => {
      this.#events.emit(reason)
    })
  }

  abort(reason?: TAbortReason): void {
    if (this.#options?.abortSignal?.aborted) {
      return
    }
    const abortController = this.#abortController
    this.resetAbortController()
    abortController.abort(reason)
  }

  get signal(): IAbortSignalFast {
    return this.#abortSignal
  }

  /**
   * Calls callback with the reason of each abort, and at once when signal is aborted already.
   * An abort that a listener makes during the notification of another abort gets no notification
   */
  subscribe(callback: (reason: TAbortReason) => void): IUnsubscribe {
    if (this.#abortSignal.aborted) {
      callback(this.#abortSignal.reason)
    }
    return this.#events.subscribe(callback)
  }
}
