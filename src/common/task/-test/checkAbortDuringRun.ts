import { expect } from 'vitest'
import { abortSignalToPromise } from 'src/common/async/abort/abortSignalToPromise'
import type { ITaskBase, TaskFunc } from '../types'

/** Checks what abort() during a run of a task with a rerun means for the calls of run() before it and after it */
export async function checkAbortDuringRun(
  createTask: (func: TaskFunc<null, number>) => ITaskBase<number>,
): Promise<void> {
  const reason = new Error('the abort reason')

  /** The first execution lasts until its abort. Each execution gives its number */
  function createTaskCounting() {
    let executions = 0
    return createTask(async (_, { abortSignal }) => {
      executions++
      const executionNumber = executions
      if (executionNumber === 1) {
        await abortSignalToPromise(abortSignal)
      }
      return executionNumber
    })
  }

  // The abort cancels the execution that the second call waits for, so the run ends with the abort
  const taskBefore = createTaskCounting()
  const run = taskBefore.run()
  void taskBefore.run()
  taskBefore.abort(reason)
  await expect(run).rejects.toBe(reason)
  // The next execution is the second one, so the canceled one has not come
  expect(await taskBefore.run()).toBe(2)

  // No abort comes after the second call, so it gets its execution
  const taskAfter = createTaskCounting()
  void taskAfter.run()
  taskAfter.abort(reason)
  expect(await taskAfter.run()).toBe(2)
}
