import { describe, it, expect, vi, afterEach } from 'vitest'
import { AbortError } from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug'
import { createTask } from './TaskBase'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'

describe('TaskBase', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs an error of the function by the console method of its level', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})

    const error = new Error('func error')
    const taskError = createTask(() => {
      throw error
    }, null)
    await expect(taskError.run()).rejects.toBe(error)

    const warning = new Error('func warning')
    const taskWarning = createTask(
      () => {
        throw warning
      },
      null,
      { logFuncError: () => LogLevel.warn },
    )
    await expect(taskWarning.run()).rejects.toBe(warning)

    // An abort gets the level debug by default
    const abortError = new AbortError('func aborted')
    const taskAborted = createTask(() => {
      throw abortError
    }, null)
    await expect(taskAborted.run()).rejects.toBe(abortError)

    expect(consoleError.mock.calls).toEqual([
      ['[TaskBase] the task function failed', error],
    ])
    expect(consoleWarn.mock.calls).toEqual([
      ['[TaskBase] the task function failed', warning],
    ])
    expect(consoleLog.mock.calls).toEqual([
      ['[TaskBase] the task function failed', abortError],
    ])
  })

  it('a run() during a run gets that run, and a run() after its end starts a new run', async () => {
    await checkRunAtEveryMoment(execute => createTask(execute, null), false)
  })

  it('a run() that a listener starts during the report of the end rejects, and the task stays idle', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    let executions = 0
    const task = createTask(() => {
      executions++
    }, null)
    let runInListener: null | Promise<void> = null
    task.subscribe(status => {
      if (status.timeLastEnd != null && runInListener == null) {
        runInListener = task.run()
      }
    })
    await task.run()
    await expect(runInListener).rejects.toThrow(
      '[TaskStatusControllerBase][run] a run cannot start while the status reports to its listeners',
    )
    // The call is refused before any report, so no listener fails
    expect(consoleError.mock.calls).toEqual([])
    expect(task.status.isRunning).toBe(false)
    await task.run()
    expect(executions).toBe(2)
  })
})
