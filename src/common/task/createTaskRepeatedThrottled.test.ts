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
    void throttled.run({ immediate: true })
    void throttled.run()
    await waitClockTimeMock(clock.time)
    // The minute counts from the end of the first run
    expect(executionTimes).toEqual([0, 10 * 1000, 70 * 1000, 80 * 1000])
  })
})
