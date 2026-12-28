import { describe, it, expect } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { createTaskRerun, TaskWithRerun } from './TaskWithRerun'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkSkipDelayInner } from './-test/checkSkipDelayInner'
import { checkAbortDuringRun } from './-test/checkAbortDuringRun'
import { checkWaitIdle } from './-test/checkWaitIdle'
import type { ITaskBase } from './types'

describe('TaskWithRerun', () => {
  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute => createTaskRerun(execute, null).rerun,
      true,
    )
  })

  it('a run() during an execution that another caller started gets an execution after it, also when that execution fails', async () => {
    let executions = 0
    const { base, rerun } = createTaskRerun(
      () => {
        executions++
        if (executions === 1) {
          throw new Error('the execution that another caller started')
        }
        return executions
      },
      null,
      { logLevel: LogLevel.none },
    )
    void base.run()
    expect(await rerun.run()).toBe(2)
  })

  it('skipRerun() cancels the execution that a run() during a run waits for', async () => {
    let executions = 0
    const { rerun } = createTaskRerun(() => {
      executions++
    }, null)
    const run = rerun.run()
    void rerun.run()
    rerun.skipRerun()
    await run
    expect(executions).toBe(1)
  })

  it('skipRerun() also cancels a rerun that other code has planned on the task that it wraps', async () => {
    let executions = 0
    const { rerun: wrapped } = createTaskRerun(() => {
      executions++
    }, null)
    const rerun = new TaskWithRerun(wrapped)
    const run = rerun.run()
    void wrapped.run()
    rerun.skipRerun()
    await run
    expect(executions).toBe(1)
  })

  it('the next execution gets the args that were set last, on this task or on the one that it wraps', async () => {
    const { base, rerun } = createTaskRerun((args: string) => args, 'first')
    expect(await rerun.run()).toBe('first')
    rerun.args = 'second'
    expect(base.args).toBe('second')
    expect(await rerun.run()).toBe('second')
    base.args = 'third'
    expect(rerun.args).toBe('third')
    expect(await rerun.run()).toBe('third')
  })

  it('an access to args throws if the task that it wraps has none', () => {
    const rerun = new TaskWithRerun({} as ITaskBase)
    const message = '[TaskWrapper] Wrapped task does not support args'
    expect(() => rerun.args).toThrow(message)
    expect(() => {
      rerun.args = null
    }).toThrow(message)
  })

  it('waitIdle() waits also for the runs that a listener starts at the end of other runs', async () => {
    await checkWaitIdle(execute => createTaskRerun(execute, null).rerun)
  })

  it('skipDelay() and a run() with immediate remove the wait of the task that it wraps, during that wait and during the execution before it', async () => {
    await checkSkipDelayInner(
      (repeated, clock) => new TaskWithRerun(repeated, { clock }),
    )
  })

  it('abort() cancels the execution that a run() before it waits for, and a run() after it gets an execution', async () => {
    await checkAbortDuringRun(
      func => createTaskRerun(func, null, { logLevel: LogLevel.none }).rerun,
    )
  })
})
