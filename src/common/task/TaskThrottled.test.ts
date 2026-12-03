import { describe, it, expect } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { ClockMock } from 'src/common/time/clock'
import { createTaskThrottled } from './TaskThrottled'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkAbortDuringRun } from './-test/checkAbortDuringRun'

describe('TaskThrottled', () => {
  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute => createTaskThrottled(execute, null).throttled,
      true,
    )
  })

  it('waitIdle() waits also for the execution that waits for its throttle time', async () => {
    const clock = new ClockMock()
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { throttleTime: 1000, clock },
    )
    await throttled.run()
    void throttled.run()
    await waitClockTimeMock(clock.time, throttled.waitIdle())
    expect(executions).toBe(2)
  })

  it('skipRerun() cancels the execution that a run() during an execution plans', async () => {
    let executions = 0
    const { throttled } = createTaskThrottled(() => {
      executions++
    }, null)
    const run = throttled.run()
    void throttled.run()
    throttled.skipRerun()
    await run
    expect(executions).toBe(1)
  })

  it('skipRerun() keeps the first execution of a run that waits for its throttle time', async () => {
    const clock = new ClockMock()
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { throttleTime: 1000, clock },
    )
    await throttled.run()
    const run = throttled.run()
    throttled.skipRerun()
    await waitClockTimeMock(clock.time, run)
    expect(executions).toBe(2)
  })

  it('abort() during the wait for the throttle time rejects the run with the abort reason', async () => {
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { throttleTime: 60 * 1000 },
    )
    await throttled.run()
    const run = throttled.run()
    const reason = new Error('the abort reason')
    throttled.abort(reason)
    await expect(run).rejects.toBe(reason)
    expect(executions).toBe(1)
  })

  it('abort() cancels the execution that a run() before it waits for, and a run() after it gets an execution', async () => {
    await checkAbortDuringRun(
      func =>
        createTaskThrottled(func, null, { logLevel: LogLevel.none }).throttled,
    )
  })
})
