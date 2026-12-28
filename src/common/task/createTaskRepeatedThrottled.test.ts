import { describe, expect, it } from 'vitest'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeatedThrottled } from './createTaskRepeatedThrottled'

describe('createTaskRepeatedThrottled', () => {
  it('the throttle time lies between whole runs of the repeated task, not between its repetitions', async () => {
    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const executionTimes: number[] = []
    const { throttled } = createTaskRepeatedThrottled(
      () => {
        executionTimes.push(clock.time.value() - timeStart)
      },
      null,
      {
        clock,
        throttleTime: 60 * 1000,
        // Each run has two executions, the second one 10 seconds after the first
        repeatStrategy: ({ totalStarts }) => ({
          delay: totalStarts === 0 ? 10 * 1000 : null,
        }),
      },
    )
    async function runTwice(): Promise<void> {
      await throttled.run()
      await throttled.run()
    }
    await waitClockTimeMock(clock.time, runTwice())
    expect(executionTimes).toEqual([0, 10 * 1000, 60 * 1000, 70 * 1000])
  })
})
