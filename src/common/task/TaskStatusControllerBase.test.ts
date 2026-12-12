import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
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
    expect(abortSignals.length).toBe(1)
    expect(abortSignals[0].aborted).toBe(true)
    // An abort leaves the status object as it is, so the report of the end in progress carries it
    expect(reports).toEqual([false, true, false])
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
        // A pending run that nothing clears, as the throttle time of TaskThrottled after this abort,
        // limited so that the run ends also when the abort does not end it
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

  it('timeLastFailedRunsStart is the start of the first of the failed runs since the last success', async () => {
    const clock = new ClockMock()
    const controller = new TaskStatusControllerBase<void>({}, { clock })
    const runError = new Error('[test] the run fails as planned')
    const timeStarts: number[] = []
    const values: (null | number)[] = [
      controller.status.timeLastFailedRunsStart,
    ]
    async function run(isSuccess: boolean): Promise<void> {
      clock.time.addValue(10)
      timeStarts.push(clock.time.value())
      await controller
        .run(() => {
          if (!isSuccess) {
            throw runError
          }
        })
        .catch(error => {
          if (error !== runError) {
            throw error
          }
        })
      values.push(controller.status.timeLastFailedRunsStart)
    }

    await run(false)
    await run(false)
    await run(true)
    await run(false)
    expect(values).toEqual([
      null,
      timeStarts[0],
      timeStarts[0],
      null,
      timeStarts[3],
    ])
  })
})
