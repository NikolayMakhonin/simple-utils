import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { LogLevel } from 'src/common/debug'
import { ClockMock } from 'src/common/time/clock'
import {
  createTaskRepeated,
  type CreateTaskRepeatedResult,
} from '../TaskRepeated'
import type { TaskRepeatStrategy, TaskRunOptionsBase } from '../types'

/** What a test does with the tasks during the run */
export type TaskCall = {
  /** In milliseconds from the start of the run */
  time: number
  call: (tasks: CreateTaskRepeatedResult<null>) => void
}

export type GetExecutionTimesOptions = {
  /** The options of the call of run() that starts the run */
  runOptions?: null | TaskRunOptionsBase
  /** How long each execution takes, in milliseconds. By default, it ends at once */
  executionDuration?: null | number
  calls?: null | TaskCall[]
}

/**
 * Makes one run of a repeated task on a mock clock, and gives the time at which each execution starts, in milliseconds from
 * the start of the run
 * @param isSuccessList Tells for each execution, in their order, whether it succeeds. The last of them ends the run, if the
 * strategy has not ended it before
 */
export async function getExecutionTimes(
  isSuccessList: boolean[],
  repeatStrategy: TaskRepeatStrategy,
  options?: null | GetExecutionTimesOptions,
): Promise<number[]> {
  const clock = new ClockMock()
  const timeStart = clock.time.value()
  const executionTimes: number[] = []
  const executionError = new Error('[test] the execution fails as planned')
  const tasks = createTaskRepeated(
    async (_args, { abortSignal }) => {
      executionTimes.push(clock.time.value() - timeStart)
      const isSuccess = isSuccessList[executionTimes.length - 1]
      if (executionTimes.length >= isSuccessList.length) {
        tasks.repeated.skipRepeat()
      }
      await delay(options?.executionDuration, abortSignal, clock)
      if (!isSuccess) {
        throw executionError
      }
    },
    null,
    { clock, repeatStrategy, logLevel: LogLevel.none },
  )
  options?.calls?.forEach(({ time, call }) => {
    clock.time.setTimeout(() => {
      call(tasks)
    }, time)
  })
  await waitClockTimeMock(
    clock.time,
    tasks.repeated.run(options?.runOptions).catch((error: unknown) => {
      // The error of the last execution becomes the error of the run
      if (error !== executionError) {
        throw error
      }
    }),
  )
  return executionTimes
}
