import { describe, it, expect, vi, afterEach } from 'vitest'
import { AbortError } from '@flemist/abort-controller-fast'
import { LogLevel } from 'src/common/debug'
import { createTask } from './TaskBase'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkWaitIdle } from './-test/checkWaitIdle'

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

  it('a run() that a listener calls during the report of the end of a run starts a new run', async () => {
    let executions = 0
    const task = createTask(() => {
      executions++
    }, null)
    const reports: boolean[] = []
    task.subscribe(({ isRunning, totalStarts }) => {
      reports.push(isRunning)
      if (!isRunning && totalStarts === 1) {
        void task.run()
      }
    })
    await task.run()
    await task.waitIdle()
    expect(executions).toBe(2)
    // The status at the subscription, the start and the end of the first run,
    // then the start of the run of the listener, which comes after the report of that end, and its end
    expect(reports).toEqual([false, true, false, true, false])
  })

  it('waitIdle() waits also for the runs that a listener starts at the end of other runs', async () => {
    await checkWaitIdle(execute => createTask(execute, null))
  })

  it('isAborted is true after abort() during a run', async () => {
    const task = createTask(
      (_, { abortSignal }) =>
        new Promise<void>(resolve => {
          abortSignal.subscribe(() => {
            resolve()
          })
        }),
      null,
    )
    const run = task.run()
    task.abort()
    await run
    expect(task.status.isAborted).toBe(true)
  })
})
