import { expect } from 'vitest'
import { abortSignalToPromise } from 'src/common/async/abort/abortSignalToPromise'
import type { ITaskBase, TaskFunc, TaskFuncOptions } from '../types'

/**
 * Checks calls of run() before and after abort() during a run of a task with a rerun.
 * The abort must cancel the execution that a call before it waits for, so the run must reject with the abort reason.
 * A call after the abort must get an execution that starts after it, because no abort came after that call.
 * The first execution of each task runs until its abort signal aborts, so that the calls come during the run,
 * and every later execution returns the count of executions
 */
export async function checkAbortDuringRun(
  createTask: (func: TaskFunc<null, number>) => ITaskBase<number>,
): Promise<void> {
  const reason = new Error('the abort reason')
  let executions = 0

  // A call before the abort
  let task = createTask(execute)
  const run = task.run()
  void task.run()
  task.abort(reason)
  await expect(run).rejects.toBe(reason)
  expect(executions).toBe(1)

  // A call after the abort
  executions = 0
  task = createTask(execute)
  void task.run()
  task.abort(reason)
  expect(await task.run()).toBe(2)
  expect(executions).toBe(2)

  async function execute(
    _: null,
    { abortSignal }: TaskFuncOptions,
  ): Promise<number> {
    executions++
    if (executions === 1) {
      await abortSignalToPromise(abortSignal)
    }
    return executions
  }
}
