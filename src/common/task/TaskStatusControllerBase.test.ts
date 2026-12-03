import { describe, it, expect, vi, afterEach } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { TaskStatusControllerBase } from './TaskStatusControllerBase'
import type { TaskStatusBase } from './types'

describe('TaskStatusControllerBase', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('a listener that throws never changes what the task does', async () => {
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
    expect(await controller.run(() => 1)).toBe(1)
    let statusLast: null | TaskStatusBase<number> = null
    controller.subscribe(status => {
      statusLast = status
    })
    expect(statusLast).toBe(controller.status)
    expect(controller.status.isRunning).toBe(false)
    // The reports of the start and of the end
    expect(consoleError.mock.calls).toEqual([
      [
        '[TaskStatusControllerBase][report] a listener of the status failed',
        error,
      ],
      [
        '[TaskStatusControllerBase][report] a listener of the status failed',
        error,
      ],
    ])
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
})
