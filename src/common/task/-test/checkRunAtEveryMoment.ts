import { expect } from 'vitest'
import type { ITaskBase } from '../types'

/**
 * Checks what a second call of run() gets at every moment of a run of a task:
 * on a new task each time, it calls run() again after 0, 1, 2, ... microtasks of the first run,
 * until a call finds that run ended, so that the calls meet every moment between two microtasks of the run,
 * also the moments after the end of its function and before the report of its end.
 * Each call must get exactly one more execution,
 * except that a call while status.isRunning is true gets that run, with no execution, for a task without a rerun
 */
export async function checkRunAtEveryMoment(
  createTask: (execute: () => void) => ITaskBase<unknown>,
  hasRerun: boolean,
): Promise<void> {
  let isRunningAtCall = true
  for (let ticks = 0; isRunningAtCall; ticks++) {
    let executions = 0
    const task = createTask(() => {
      executions++
    })
    void task.run()
    for (let i = 0; i < ticks; i++) {
      await Promise.resolve()
    }
    isRunningAtCall = task.status.isRunning
    const executionsAtCall = executions
    await task.run()
    expect(executions).toBe(
      executionsAtCall + (isRunningAtCall && !hasRerun ? 0 : 1),
    )
  }
}
