import {
  AbortControllerFast,
  type IAbortControllerFast,
  type IAbortSignalFast,
  type IUnsubscribe,
} from '@flemist/abort-controller-fast'
import { EMPTY_FUNC } from 'src/common/constants'
import { type IObservable, Subject } from 'src/common/rx'
import { combineAbortSignals } from './combineAbortSignals'

type Reason = IAbortSignalFast['reason']

export type AbortControllerReusableOptions = {
  /**
   * When it aborts, `signal` aborts with the same reason. This abort is final: no new signal follows, and the method abort
   * does nothing any more
   */
  abortSignal?: null | IAbortSignalFast
}

/**
 * Like an AbortController, but it can abort again and again. Each call of abort aborts the present signal and puts a new
 * one in its place. So work that starts later can take the new signal
 */
export class AbortControllerReusable
  implements IAbortControllerFast, IObservable<Reason>
{
  readonly #outerSignal: IAbortSignalFast | null | undefined
  readonly #aborts: Subject<Reason>
  // One function for all signals, so that an abort does not have to create one
  readonly #onAbort = (reason: Reason): void => {
    void this.#aborts.emit(reason)
  }
  #abortController!: IAbortControllerFast
  #signal!: IAbortSignalFast

  constructor(options?: null | AbortControllerReusableOptions) {
    const outerSignal = options?.abortSignal
    this.#outerSignal = outerSignal
    this.#aborts = new Subject<Reason>({
      // A callback of subscribe can call abort again. With `false`, no callback is called for this inner abort. By
      // default, the inner call of abort would throw
      actionOnCircular: false,
      // The outer signal can live as long as the program. So a subscription to it that lasts longer than the callbacks
      // would keep each controller in memory
      startStopNotifier:
        outerSignal && (() => outerSignal.subscribe(this.#onAbort)),
    })
    this.#renew()
  }

  /** Puts a new controller and its signal in the place of the present ones */
  #renew(): void {
    this.#abortController = new AbortControllerFast()
    const { signal } = this.#abortController
    // It has to be the first callback of the signal. If a later one aborts again, the callbacks of subscribe have already
    // got the first reason
    signal.subscribe(this.#onAbort)
    // The function combineAbortSignals also accepts a missing signal, but then an abort took 4 times as long in Node.js 22
    this.#signal = this.#outerSignal
      ? combineAbortSignals(signal, this.#outerSignal)
      : signal
  }

  abort(reason?: Reason): void {
    if (this.#outerSignal?.aborted) {
      return
    }
    const abortController = this.#abortController
    // Before the abort, so that a callback of the old signal already finds the new one
    this.#renew()
    abortController.abort(reason)
  }

  get signal(): IAbortSignalFast {
    return this.#signal
  }

  /**
   * Calls `callback` with the reason of each abort, until the returned function is called. If the option `abortSignal` has
   * aborted already, it calls `callback` at once.
   * A callback can call abort itself. This inner abort also aborts the present signal, but no callback is called for it.
   * Each callback is called also if another one throws, and their errors go to the code that aborts
   */
  subscribe(callback: (reason: Reason) => void): IUnsubscribe {
    if (this.#signal.aborted) {
      // Only an abort of the outer signal leaves the present signal aborted, and no other abort can follow it
      callback(this.#signal.reason)
      return EMPTY_FUNC
    }
    return this.#aborts.subscribe(callback)
  }
}
