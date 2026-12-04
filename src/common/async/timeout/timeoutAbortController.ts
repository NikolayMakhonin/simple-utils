import {
  AbortControllerFast,
  AbortError,
  type IAbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { type IClock, clockReal } from 'src/common/time/clock'

/** A timeout and an outer abort signal, each of which aborts the operation that takes them */
export type TimeoutArgs = {
  abortSignal?: null | IAbortSignalFast
  /** Milliseconds counted by clock. Without it there is no timeout */
  timeout?: null | number
  /** Counts the timeout. Default: clockReal */
  clock?: null | IClock
}

/**
 * Creates an abort controller that aborts with an AbortError when timeout passes,
 * or with the reason of abortSignal when that signal aborts.
 * Its abort stops its timer and its subscription to abortSignal,
 * so abort it when the operation ends.
 * Without timeout it gives null, and the caller uses abortSignal directly
 */
export function timeoutAbortController(
  args: undefined | null | TimeoutArgs,
): IAbortControllerFast | null {
  if (!args || args.timeout == null) {
    return null
  }
  const abortController = new AbortControllerFast()
  const clock = args.clock ?? clockReal
  const timer = clock.time.setTimeout(() => {
    abortController.abort(
      new AbortError(
        `[timeoutAbortController] Timeout error: ${args.timeout}ms`,
      ),
    )
  }, args.timeout)
  const unsubscribe = args.abortSignal?.subscribe(reason => {
    abortController.abort(reason)
  })
  abortController.signal.subscribe(() => {
    clock.time.clearTimeout(timer)
    unsubscribe?.()
  })
  return abortController
}
