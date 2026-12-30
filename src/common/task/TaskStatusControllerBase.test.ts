import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { Derived } from 'src/common/rx'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { ClockMock } from 'src/common/time/clock'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import type { TaskStatusBase } from './types'

describe('TaskStatusControllerBase', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('a listener that throws changes neither what the task does nor what the other listeners get', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const controller = new TaskStatusControllerBase<number>({}, null)
    const error = new Error('listener error')
    let isSubscribed = false
    controller.subscribe(() => {
      // The subscription gets the last status at once, before the reports of the run
      if (isSubscribed) {
        throw error
      }
    })
    isSubscribed = true
    const reports: TaskStatusBase<number>[] = []
    controller.subscribe(status => {
      reports.push(status)
    })
    expect(await controller.run(() => 1)).toBe(1)
    // The status at the subscription, the start, and the end
    expect(reports.map(o => o.isRunning)).toEqual([false, true, false])
    expect(reports[2]).toBe(controller.status)
    // The reports of the start and of the end
    expect(consoleError.mock.calls).toEqual([
      [
        '[TaskStatusControllerBase][subscribe] a listener of the status failed',
        error,
      ],
      [
        '[TaskStatusControllerBase][subscribe] a listener of the status failed',
        error,
      ],
    ])
  })

  it('an error of invalidate is logged too, and the run goes on', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const controller = new TaskStatusControllerBase<number>({}, null)
    const error = new Error('invalidate error')
    controller.subscribe(
      () => {},
      () => {
        throw error
      },
    )
    expect(await controller.run(() => 1)).toBe(1)
    const call = [
      '[TaskStatusControllerBase][subscribe] a listener of the status failed',
      error,
    ]
    // For the start and for the end
    expect(consoleError.mock.calls).toEqual([call, call])
  })

  it('a listener that aborts the task during the report of the end of a run aborts its signal without an error', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    const reports: boolean[] = []
    const abortSignals: IAbortSignalFast[] = []
    const abortErrors: unknown[] = []
    controller.subscribe(status => {
      reports.push(status.isRunning)
      if (status.timeLastEnd != null && abortSignals.length === 0) {
        abortSignals.push(controller.abortSignal)
        try {
          controller.abort()
        } catch (error) {
          abortErrors.push(error)
        }
      }
    })
    await controller.run(() => {})
    expect(abortErrors).toEqual([])
    expect(abortSignals.map(o => o.aborted)).toEqual([true])
    // The abort does not change the status, so no report follows that of the end
    expect(reports).toEqual([false, true, false])
  })

  it('an abort() that a listener calls during the report of the start of a run rejects that run without an execution', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    const reason = new Error('the abort reason')
    let isAborted = false
    controller.subscribe(status => {
      if (status.isRunning && !isAborted) {
        isAborted = true
        controller.abort(reason)
      }
    })
    const executions: boolean[] = []
    function func(isFirst: boolean) {
      executions.push(isFirst)
    }
    await expect(controller.run(func)).rejects.toBe(reason)
    await controller.run(func)
    await controller.run(func)
    // The aborted run has not called func, so the first call comes in the second run
    expect(executions).toEqual([true, false])
  })

  it('a run that calls func twice is one run for the listeners, and its signal aborts only at the end of the run', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    const reports: boolean[] = []
    controller.subscribe(status => {
      reports.push(status.isRunning)
    })
    const abortedAtCalls: boolean[] = []
    await controller.run(
      () => {
        abortedAtCalls.push(controller.status.abortSignal.aborted)
      },
      () => abortedAtCalls.length < 2,
    )
    expect(abortedAtCalls).toEqual([false, false])
    expect(reports).toEqual([false, true, false])
    const { abortSignal } = controller.status
    expect(abortSignal.reason).toBeInstanceOf(AbortError)
    expect(() => {
      abortSignal.throwIfAborted()
    }).toThrow('[TaskStatusControllerBase] the run has ended')
  })

  it('a run executes func again for a pending run exclusively while the abort signal of the options is not aborted', async () => {
    const abortController = new AbortControllerFast()
    const controller = new TaskStatusControllerBase<void>(
      {},
      { abortSignal: abortController.signal },
    )
    let executions = 0
    let pendingRunChecks = 0
    await controller.run(
      () => {
        executions++
        abortController.abort()
      },
      () => {
        pendingRunChecks++
        // A call of run() can still wait for an execution after this abort. The limit ends the run also if the abort does not
        return pendingRunChecks < 100
      },
    )
    expect(executions).toBe(1)
  })

  it('the listeners get the end of a run that ends after the abort of the signal of the options', async () => {
    const abortController = new AbortControllerFast()
    const controller = new TaskStatusControllerBase<void>(
      {},
      { abortSignal: abortController.signal },
    )
    const reports: boolean[] = []
    controller.subscribe(status => {
      reports.push(status.isRunning)
    })
    await controller.run(() => {
      abortController.abort()
    })
    // The status before the run, its start, the abort during the run, and its end
    expect(reports).toEqual([false, true, true, false])
  })

  it('with an aborted signal in the options, run() rejects without a run, and a listener gets the status once', async () => {
    const abortController = new AbortControllerFast()
    const reason = new Error('the abort reason')
    abortController.abort(reason)
    const controller = new TaskStatusControllerBase<void>(
      {},
      { abortSignal: abortController.signal },
    )
    const totalStarts: number[] = []
    controller.subscribe(status => {
      totalStarts.push(status.totalStarts)
    })
    await expect(controller.run(() => {})).rejects.toBe(reason)
    expect(totalStarts).toEqual([0])
  })

  it('nobody has to handle the promise of run(), also if the run fails or cannot start', async () => {
    const abortController = new AbortControllerFast()
    const controller = new TaskStatusControllerBase<void>(
      {},
      { abortSignal: abortController.signal },
    )
    // An unhandled rejection would fail the whole test run
    void controller.run(() => {
      throw new Error('[test] the run fails as planned')
    })
    await waitMicrotasks()
    expect(controller.status.lastFailedRuns).toBe(1)
    abortController.abort()
    void controller.run(() => {})
    await waitMicrotasks()
    expect(controller.status.totalStarts).toBe(1)
  })

  it('wait() resolves at the end of the run in progress, also of a failed one, and at once if there is none', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    await expect(controller.wait()).resolves.toBeUndefined()
    let isEnded = false
    void controller.run(async () => {
      await waitMicrotasks()
      isEnded = true
      throw new Error('[test] the run fails as planned')
    })
    await controller.wait()
    expect(isEnded).toBe(true)
  })

  it('a run() during a run gets this run, also after an abort of the signal of the options', async () => {
    const abortController = new AbortControllerFast()
    const controller = new TaskStatusControllerBase<number>(
      {},
      { abortSignal: abortController.signal },
    )
    const run = controller.run(async () => {
      await waitMicrotasks()
      return 1
    })
    abortController.abort()
    expect(await controller.run(() => 2)).toBe(1)
    expect(await run).toBe(1)
  })

  it('an error of a callback that func has left on the signal of its run is logged at the end of the run, and changes neither its outcome nor the report of its end', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const controller = new TaskStatusControllerBase<number>({}, null)
    const reports: boolean[] = []
    controller.subscribe(status => {
      reports.push(status.isRunning)
    })
    const error = new Error('callback error')
    const run = controller.run(() => {
      controller.status.abortSignal.subscribe(() => {
        throw error
      })
      return 1
    })
    expect(await run).toBe(1)
    expect(controller.status).toMatchObject({
      lastHasError: false,
      lastResult: 1,
      lastSuccessRuns: 1,
    })
    expect(reports).toEqual([false, true, false])
    expect(consoleError.mock.calls).toEqual([
      [
        '[TaskStatusControllerBase][run] a callback of the abort signal failed at the end of the run',
        error,
      ],
    ])
  })

  it('is subscribed to the abort signal of the options only while somebody listens, also if func leaves a subscription behind', async () => {
    const abortSignal = new AbortSignalMock()
    const controller = new TaskStatusControllerBase<void>({}, { abortSignal })
    function func() {
      controller.status.abortSignal.subscribe(() => {})
    }
    await controller.run(func)
    expect(abortSignal.subscriptionCount).toBe(0)
    const unsubscribe = controller.subscribe(() => {})
    await controller.run(func)
    expect(abortSignal.subscriptionCount).toBe(1)
    unsubscribe()
    expect(abortSignal.subscriptionCount).toBe(0)
  })

  it('a Derived of the status and of a value that depends on it never mixes an old status with a new one', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    const isRunning = new Derived([controller], ([status]) => status.isRunning)
    const both = new Derived(
      [controller, isRunning],
      ([status, value]) => `${status.isRunning} ${value}`,
    )
    const values: string[] = []
    both.subscribe(value => {
      values.push(value)
    })
    await controller.run(() => {})
    expect(values).toEqual(['false false', 'true true', 'false false'])
  })

  it('if a run goes on after an abort(), the old and the new listeners get its new signal', async () => {
    const controller = new TaskStatusControllerBase<void>({}, null)
    let signalReported: IAbortSignalFast | null = null
    controller.subscribe(status => {
      signalReported = status.abortSignal
    })
    let executions = 0
    await controller.run(
      () => {
        executions++
        if (executions === 1) {
          controller.abort()
          return
        }
        const { abortSignal } = controller.status
        expect(abortSignal.aborted).toBe(false)
        expect(signalReported).toBe(abortSignal)
        let signalOfNewListener: IAbortSignalFast | null = null
        controller.subscribe(status => {
          signalOfNewListener = status.abortSignal
        })
        expect(signalOfNewListener).toBe(abortSignal)
      },
      () => executions < 2,
    )
    expect(executions).toBe(2)
  })

  it('an error of successPredicate is logged and becomes the error of the run, and the listeners get the end of this run', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = new Error('predicate error')
    const controller = new TaskStatusControllerBase<number>(
      {},
      {
        successPredicate() {
          throw error
        },
      },
    )
    const reports: TaskStatusBase<number>[] = []
    controller.subscribe(status => {
      reports.push(status)
    })
    await expect(controller.run(() => 1)).rejects.toBe(error)
    expect(reports.map(o => o.isRunning)).toEqual([false, true, false])
    expect(reports[2]).toMatchObject({
      lastHasError: true,
      lastError: error,
      lastResult: undefined,
      lastFailedReason: error,
      lastFailedRuns: 1,
    })
    expect(consoleError.mock.calls).toEqual([
      ['[taskStatusEnd] successPredicate failed', error],
    ])
  })

  it('the status tells about the run in progress, and about the last run that has ended', async () => {
    const clock = new ClockMock()
    const controller = new TaskStatusControllerBase<string>({}, { clock })
    const time = clock.time.value()
    let expected: Partial<TaskStatusBase> = {
      isRunning: false,
      isAborted: false,
      timeFirstStart: null,
      timeLastStart: null,
      timeLastStartCompleted: null,
      timeLastEnd: null,
      timeLastSuccess: null,
      timeLastFailed: null,
      timeLastFailedRunsStart: null,
      lastHasError: false,
      totalStarts: 0,
    }
    /** Checks that exactly these fields have changed since the last check */
    function checkChanges(changes: Partial<TaskStatusBase>) {
      expected = { ...expected, ...changes }
      const {
        abortSignal: _signal,
        clock: _clock,
        ...status
      } = controller.status
      expect(status).toEqual(expected)
    }
    /** Makes a run that starts 5 ms after the last one and lasts 5 ms, and checks what its start and its end change */
    async function checkRun(
      func: () => string,
      changesAtStart: Partial<TaskStatusBase>,
      changesAtEnd: Partial<TaskStatusBase>,
    ) {
      clock.time.addValue(5)
      const run = controller.run(() => {
        checkChanges({ isRunning: true, ...changesAtStart })
        clock.time.addValue(5)
        return func()
      })
      // The status holds the outcome of the run
      await run.catch(() => {})
      checkChanges({ isRunning: false, ...changesAtEnd })
    }
    const error = new Error('[test] the run fails as planned')
    function fail(): never {
      throw error
    }

    checkChanges({})
    await checkRun(
      () => 'first',
      { timeFirstStart: time + 5, timeLastStart: time + 5, totalStarts: 1 },
      {
        timeLastStartCompleted: time + 5,
        timeLastEnd: time + 10,
        timeLastSuccess: time + 10,
        lastResult: 'first',
        lastSuccessRuns: 1,
        lastFailedRuns: 0,
      },
    )
    await checkRun(
      fail,
      { timeLastStart: time + 15, totalStarts: 2 },
      {
        timeLastStartCompleted: time + 15,
        timeLastEnd: time + 20,
        timeLastFailed: time + 20,
        timeLastFailedRunsStart: time + 15,
        lastHasError: true,
        lastError: error,
        lastFailedReason: error,
        lastResult: undefined,
        lastSuccessRuns: 0,
        lastFailedRuns: 1,
      },
    )
    await checkRun(
      () => {
        controller.abort()
        return fail()
      },
      { timeLastStart: time + 25, totalStarts: 3 },
      {
        isAborted: true,
        timeLastStartCompleted: time + 25,
        timeLastEnd: time + 30,
        timeLastFailed: time + 30,
        lastFailedRuns: 2,
      },
    )
    await checkRun(
      () => 'fourth',
      { isAborted: false, timeLastStart: time + 35, totalStarts: 4 },
      {
        timeLastStartCompleted: time + 35,
        timeLastEnd: time + 40,
        timeLastSuccess: time + 40,
        timeLastFailedRunsStart: null,
        lastHasError: false,
        lastError: undefined,
        lastFailedReason: undefined,
        lastResult: 'fourth',
        lastSuccessRuns: 1,
        lastFailedRuns: 0,
      },
    )
    await checkRun(
      () => 'fifth',
      { timeLastStart: time + 45, totalStarts: 5 },
      {
        timeLastStartCompleted: time + 45,
        timeLastEnd: time + 50,
        timeLastSuccess: time + 50,
        lastResult: 'fifth',
        lastSuccessRuns: 2,
      },
    )
  })
})
