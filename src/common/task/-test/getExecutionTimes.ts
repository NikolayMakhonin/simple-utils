import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { LogLevel } from 'src/common/debug'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeated } from '../TaskRepeated'
import type { TaskRepeatStrategy } from '../types'

/**
 * Returns the times of the executions of a repeated task by repeatStrategy, counted on a mock clock from the start of its run.
 * The executions succeed or fail in the order of isSuccessList.
 * The run ends after the last of them, or earlier when the strategy ends it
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
