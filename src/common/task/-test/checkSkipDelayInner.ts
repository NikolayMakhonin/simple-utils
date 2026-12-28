import { expect } from 'vitest'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeated, type ITaskRepeated } from '../TaskRepeated'
import type { ITaskBase, ITaskDelay } from '../types'

/**
 * Checks skipDelay() and a run() with immediate of a task that wraps a repeated one. The repeated task executes its function
 * for a second, waits a minute, and executes it once more.
 * Both calls have to remove this wait, whether they come during the first execution or during the wait, because a caller
 * cannot know what the task does at that moment. So the second execution starts right after the first one, or at once.
 * The run() also gets an execution of its own after these two. For the task that it is called on, a whole run of the repeated
 * task is one execution, and this one has started before the call
 */
export async function checkSkipDelayInner(
  createTask: (
    repeated: ITaskRepeated<null>,
    clock: ClockMock,
  ) => ITaskBase & ITaskDelay,
): Promise<void> {
  await test(500, skipDelay, [0, 1000])
  await test(30 * 1000, skipDelay, [0, 30 * 1000])
  await test(500, runImmediate, [0, 1000, 2000])
  await test(30 * 1000, runImmediate, [0, 30 * 1000, 31 * 1000])

  function skipDelay(task: ITaskBase & ITaskDelay): void {
    task.skipDelay()
  }

  function runImmediate(task: ITaskBase & ITaskDelay): void {
    void task.run({ immediate: true })
  }

  async function test(
    callTime: number,
    call: (task: ITaskBase & ITaskDelay) => void,
    expected: number[],
  ): Promise<void> {
    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const executionTimes: number[] = []
    const { repeated } = createTaskRepeated(
      async (_args, { abortSignal }) => {
        executionTimes.push(clock.time.value() - timeStart)
        await delay(1000, abortSignal, clock)
      },
      null,
      {
        clock,
        // Repeats the first execution alone, after a minute
        repeatStrategy: () => ({
          delay: executionTimes.length === 0 ? 60 * 1000 : null,
        }),
      },
    )
    const task = createTask(repeated, clock)
    clock.time.setTimeout(() => {
      call(task)
    }, callTime)
    await waitClockTimeMock(clock.time, task.run())
    expect(executionTimes).toEqual(expected)
  }
}
