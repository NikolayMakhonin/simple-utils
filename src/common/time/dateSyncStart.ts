import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug/LogLevel'
import { logTaskError } from 'src/common/task/logTaskError'
import { mergeRepeatStrategies } from 'src/common/task/mergeRepeatStrategies'
import { repeatStrategyInterval } from 'src/common/task/repeatStrategyInterval'
import { repeatStrategyRetry } from 'src/common/task/repeatStrategyRetry'
import type { TaskOptionsBase } from 'src/common/task/TaskBase'
import {
  createTaskRepeated,
  type CreateTaskRepeatedResult,
} from 'src/common/task/TaskRepeated'
import type {
  NumberRange,
  PromiseLikeOrValue,
  Unsubscribe,
} from 'src/common/types/common'
import type { GetDateInetOptions } from './getDateInet'
import { DATE_HEADER_LAG_MAXIMUM, getDateInetRange } from './getDateInetRange'
import {
  type ClockDateReal,
  clockDateReal as clockDateRealDefault,
} from './clock-date'

// An hour after a success. Meanwhile, clockDateReal.value() drifts by a fraction of a second, which is less than the
// precision of internet time, a second
const MEASURE_INTERVAL = 3_600_000

// A second after the first failure, because the network can fail for a moment only. Then the delay doubles up to 10
// seconds, so the next measurement comes within 10 seconds after the network returns
const MEASURE_RETRY_DELAYS = { min: 1000, max: 10_000 }

// A minute. If a page ends without getting hidden before, for example in a crash, the last saved state is at most a minute
// old
const SAVE_INTERVAL = 60_000

// A second. After the clock of the device was set forward, clockDateReal.value() stays ahead for at most a second before a
// measurement starts
const JUMP_CHECK_INTERVAL = 1000

/** The state of a ClockDateReal for a restart. Its fields are the arguments of updateOffset */
export type DateSyncStored = {
  offset: number
  dateMinimum: number | null
}

/**
 * The option logFuncError gets the error of each failed measurement, and each error of `save` and of `onMeasure`, also a
 * rejection of a promise that they return. An error of these two functions has no effect on the measurements.
 * If logFuncError is missing or gives null, the level is debug for an AbortError and for a DateSyncRangeWidthError, and
 * error for every other error
 */
export type DateSyncStartOptions = Pick<TaskOptionsBase, 'logFuncError'> & {
  /** How to ask a web server for the time */
  dateInetOptions?: null | Omit<GetDateInetOptions, 'abortSignal'>
  /**
   * The widest range of real time that a measurement should give, in milliseconds. A wider one also corrects
   * clockDateReal, but the measurement counts as failed, so the next one follows soon. A range is as wide as
   * DATE_HEADER_LAG_MAXIMUM plus the duration of the request, so a smaller number than this constant is not allowed
   */
  rangeWidthMaximum: number
  /**
   * Keeps the state of clockDateReal for the next start of the program. It is called again and again, so that the last
   * state is fresh when the program ends. The sync does not wait for a promise that it returns, so the next call can
   * come before this promise ends
   */
  save: (stored: DateSyncStored) => PromiseLikeOrValue<void>
  /**
   * Is called after each measurement, but not at the start. The error is null after a success. Otherwise, it tells why the
   * measurement failed, for example because the server did not answer, or because the range was wider than
   * rangeWidthMaximum (a DateSyncRangeWidthError)
   */
  onMeasure?: null | ((error: unknown) => PromiseLikeOrValue<void>)
  /** The clock to correct. Default: clockDateReal */
  clockDateReal?: null | ClockDateReal
}

/**
 * Keeps clockDateReal on internet time in the background, until the returned function is called.
 * After a restart of the program, pass the state that `save` has kept to clockDateReal.updateOffset before anything reads the
 * clock. Until then, the clock shows the time of the device
 */
export function dateSyncStart(options: DateSyncStartOptions): Unsubscribe {
  const dateSync = new DateSync(options)
  dateSync.measure()

  const listenersAbortController = new AbortController()
  const { signal } = listenersAbortController
  // Only a page has a document. Web workers have the event online too, and Node.js has no events
  if (typeof document !== 'undefined') {
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          dateSync.save()
        } else {
          dateSync.measure()
        }
      },
      { signal },
    )
  }
  if (typeof globalThis.addEventListener !== 'undefined') {
    globalThis.addEventListener(
      'online',
      () => {
        dateSync.measure()
      },
      { signal },
    )
  }

  const saveTimer = setInterval(() => {
    dateSync.save()
  }, SAVE_INTERVAL)
  const jumpCheckTimer = setInterval(() => {
    dateSync.measureAfterJump()
  }, JUMP_CHECK_INTERVAL)

  return () => {
    listenersAbortController.abort()
    clearInterval(saveTimer)
    clearInterval(jumpCheckTimer)
    dateSync.stop()
  }
}

/**
 * The error of a measurement of dateSyncStart whose range is wider than rangeWidthMaximum. The server has answered too
 * slowly for the wanted precision, but the measurement has corrected the clock all the same
 */
export class DateSyncRangeWidthError extends Error {
  constructor(rangeWidth: number, rangeWidthMaximum: number) {
    super(
      `[dateSyncStart] range of internet time (${rangeWidth} ms) is wider than rangeWidthMaximum (${rangeWidthMaximum} ms)`,
    )
    this.name = 'DateSyncRangeWidthError'
  }
}

/** Measures internet time again and again, and corrects a ClockDateReal by it */
class DateSync {
  readonly #options: DateSyncStartOptions
  readonly #clockDateReal: ClockDateReal
  readonly #abortController = new AbortControllerFast()
  readonly #tasks: CreateTaskRepeatedResult
  // The width of the last measured range. Before the first one, the clock cannot get ahead of it
  #rangeWidth = Infinity

  constructor(options: DateSyncStartOptions) {
    const { rangeWidthMaximum } = options
    // The comparison is negated, so that it also rejects NaN
    if (!(rangeWidthMaximum >= DATE_HEADER_LAG_MAXIMUM)) {
      throw new Error(
        `[dateSyncStart] rangeWidthMaximum (${rangeWidthMaximum}) should be >= ${DATE_HEADER_LAG_MAXIMUM}`,
      )
    }
    this.#options = options
    this.#clockDateReal = options.clockDateReal ?? clockDateRealDefault
    this.#tasks = createTaskRepeated(
      (_, { abortSignal }) => this.#measure(abortSignal),
      null,
      {
        repeatStrategy: mergeRepeatStrategies(
          repeatStrategyRetry({ delays: MEASURE_RETRY_DELAYS }),
          repeatStrategyInterval({ interval: MEASURE_INTERVAL }),
        ),
        abortSignal: this.#abortController.signal,
        // On a slow network, a range that is too wide is normal. In console.error or console.warn, it would look like a
        // defect of the program, for example to a test that fails at every such message
        logFuncError: error =>
          options.logFuncError?.(error) ??
          (error instanceof DateSyncRangeWidthError ? LogLevel.debug : null),
      },
    )
  }

  /** Starts a measurement now, or right after the one in progress. The measurements then go on by themselves */
  measure(): void {
    void this.#tasks.repeated.run({ immediate: true })
  }

  /** Ends the measurements for ever */
  stop(): void {
    this.#abortController.abort(new AbortError('[dateSyncStart] stopped'))
  }

  /** Gives the state of the clock to the option save. Before the first update of the clock, there is none */
  save(): void {
    const { offset, dateMinimum } = this.#clockDateReal
    if (offset != null) {
      void this.#callOption('save', () =>
        this.#options.save({ offset, dateMinimum }),
      )
    }
  }

  /**
   * Starts a measurement if the clock has got ahead of the last measured range. After a sleep of the device, or after its
   * clock was set forward, Date.now() jumps ahead, and clockDateReal.value() jumps with it. Only a measurement can tell a
   * sleep from a wrong clock of the device
   */
  measureAfterJump(): void {
    // The status of rerun tells about single measurements, and that of repeated about all of them as one run
    const { isRunning, lastFailedRuns } = this.#tasks.rerun.status
    // The measurement in progress corrects the clock. After a failed one, the next one comes by its own delay, and a
    // measurement started here would cut this delay short
    if (isRunning || lastFailedRuns) {
      return
    }
    const date = this.#clockDateReal.value()
    const { dateMinimum } = this.#clockDateReal
    // Both dates are rounded down to whole milliseconds, which can add 1 to their difference
    if (dateMinimum != null && date - dateMinimum > this.#rangeWidth + 1) {
      this.measure()
    }
  }

  async #measure(abortSignal: IAbortSignalFast): Promise<void> {
    const { dateInetOptions, rangeWidthMaximum } = this.#options
    let range: NumberRange
    try {
      range = await getDateInetRange({ ...dateInetOptions, abortSignal })
    } catch (error) {
      if (!abortSignal.aborted) {
        this.#callOnMeasure(error)
      }
      throw error
    }

    this.#clockDateReal.updateDate(range)
    const rangeWidth = range[1] - range[0]
    this.#rangeWidth = rangeWidth
    this.save()
    if (rangeWidth > rangeWidthMaximum) {
      const error = new DateSyncRangeWidthError(rangeWidth, rangeWidthMaximum)
      this.#callOnMeasure(error)
      // Then the task measures again
      throw error
    }
    this.#callOnMeasure(null)
  }

  #callOnMeasure(error: unknown): void {
    void this.#callOption('onMeasure', () => this.#options.onMeasure?.(error))
  }

  /**
   * Calls a function of the options. An error that it throws, or with which its promise rejects, is logged and has no
   * other effect. The callers do not wait for the promise, because one that never ends would stop the measurements
   */
  async #callOption(
    name: 'save' | 'onMeasure',
    call: () => PromiseLikeOrValue<void>,
  ): Promise<void> {
    try {
      await call()
    } catch (error) {
      const { logFuncError } = this.#options
      logTaskError(`[dateSyncStart] the option ${name} failed`, error, {
        logFuncError,
      })
    }
  }
}
