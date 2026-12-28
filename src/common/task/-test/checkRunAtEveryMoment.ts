import { expect } from 'vitest'
import type { ITaskBase } from '../types'

/**
 * Checks a second call of run() at each moment of a run: right after its start, one microtask later, two later, and so on,
 * until the call comes after the end of the run. Each time, it takes a new task. One of these moments lies between the
 * end of the function and the end of the run.
 * The second call has to get exactly one more execution. But without a rerun, a call during the run gets this run, and no
 * other execution
 */
export async function checkRunAtEveryMoment(
  createTask: (execute: () => void) => ITaskBase<unknown>,
  hasRerun: boolean,
): Promise<void> {
  let microtasksCount = 0
  let isRunningAtCall: boolean
  do {
    let executions = 0
    const task = createTask(() => {
      executions++
    })
    void task.run()
    for (let i = 0; i < microtasksCount; i++) {
      await Promise.resolve()
    }
    isRunningAtCall = task.status.isRunning
    const executionsAtCall = executions
    await task.run()
    const executionsExpected = isRunningAtCall && !hasRerun ? 0 : 1
    expect(executions - executionsAtCall).toBe(executionsExpected)
    microtasksCount++
  } while (isRunningAtCall)
}
