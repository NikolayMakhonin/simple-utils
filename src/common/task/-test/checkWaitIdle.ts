import { expect } from 'vitest'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import type { ITaskBase } from '../types'

/** Checks that waitIdle() also waits for the runs that a listener of the status starts at the end of other runs */
export async function checkWaitIdle(
  createTask: (execute: () => Promise<void>) => ITaskBase<unknown>,
): Promise<void> {
  const runsCount = 5
  let executionsEnded = 0
  const task = createTask(async () => {
    // A waitIdle() that does not wait for this execution resolves before its end
    await waitMicrotasks()
    executionsEnded++
  })
  task.subscribe(({ isRunning, totalStarts }) => {
    if (!isRunning && totalStarts > 0 && totalStarts < runsCount) {
      void task.run()
    }
  })
  void task.run()
  await task.waitIdle()
  expect(task.status.isRunning).toBe(false)
  expect(executionsEnded).toBe(runsCount)
}
