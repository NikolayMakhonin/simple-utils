import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { LogLevel } from 'src/common/debug'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeated } from '../TaskRepeated'
import type { TaskRepeatStrategy } from '../types'

/**
 * Runs a repeated task by repeatStrategy on a mock clock, whose executions succeed or fail in the order of isSuccessList,
 * ends the run at the last of them, and returns the times of the executions since the start of the run,
 * so that a test sees when the strategy repeats the task
 */
export async function getExecutionTimes(
  isSuccessList: boolean[],
  repeatStrategy: TaskRepeatStrategy,
): Promise<number[]> {
  const clock = new ClockMock()
  const timeStart = clock.time.value()
  const executionTimes: number[] = []
  const executionError = new Error('[test] the execution fails as planned')
  const { repeated } = createTaskRepeated(
    () => {
      executionTimes.push(clock.time.value() - timeStart)
      if (executionTimes.length >= isSuccessList.length) {
        repeated.skipRepeat()
      }
      if (!isSuccessList[executionTimes.length - 1]) {
        throw executionError
      }
    },
    null,
    { clock, repeatStrategy, logLevel: LogLevel.none },
  )
  await waitClockTimeMock(
    clock.time,
    repeated.run().catch(error => {
      // The run ends with the error of its last execution when that execution fails
      if (error !== executionError) {
        throw error
      }
    }),
  )
  return executionTimes
}
