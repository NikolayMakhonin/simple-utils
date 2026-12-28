import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { EMPTY_FUNC } from 'src/common/constants'
import { ClockMock } from 'src/common/time/clock'
import { createTask } from './TaskBase'
import {
  createTaskThrottled,
  type ITaskThrottled,
  TaskThrottled,
  type ThrottleOptions,
} from './TaskThrottled'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkSkipDelayInner } from './-test/checkSkipDelayInner'
import { checkAbortDuringRun } from './-test/checkAbortDuringRun'
import { checkWaitIdle } from './-test/checkWaitIdle'

describe('TaskThrottled', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  type TimedCall = [
    time: number,
    call: (throttled: ITaskThrottled<null>) => void,
  ]

  type GetStartsOptions = ThrottleOptions & {
    /** How long each execution takes. The default is 100 ms */
    executionDuration?: number
  }

  /**
   * Makes calls on a throttled task at the given times, and gives the times at which its executions start. All times are in
   * milliseconds from the start of the test, on a mock clock. The default throttleTime is a second
   */
  async function getStarts(
    calls: TimedCall[],
    options?: GetStartsOptions,
  ): Promise<number[]> {
    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const starts: number[] = []
    const { throttled } = createTaskThrottled(
      async (_, { abortSignal }) => {
        starts.push(clock.time.value() - timeStart)
        await delay(options?.executionDuration ?? 100, abortSignal, clock)
      },
      null,
      { throttleTime: 1000, ...options, clock },
    )
    for (const [time, call] of calls) {
      clock.time.setTimeout(() => {
        call(throttled)
      }, time)
    }
    await waitClockTimeMock(clock.time)
    return starts
  }

  function run(throttled: ITaskThrottled<null>): void {
    void throttled.run()
  }

  function runImmediate(throttled: ITaskThrottled<null>): void {
    void throttled.run({ immediate: true })
  }

  /** Calls run() again and again, at a constant interval, for the first and the last time at the given times */
  function runEvery(
    interval: number,
    first: number,
    last: number,
  ): TimedCall[] {
    const calls: TimedCall[] = []
    for (let time = first; time <= last; time += interval) {
      calls.push([time, run])
    }
    return calls
  }

  it('an execution starts throttleTime after the last run(), so calls that come closer together lead to one execution', async () => {
    // The first call waits too
    expect(await getStarts([[0, run]])).toEqual([1000])
    expect(await getStarts(runEvery(900, 0, 4500))).toEqual([5500])
    // After more than throttleTime, a call begins a new series
    expect(await getStarts([...runEvery(500, 0, 1000), [2500, run]])).toEqual([
      2000, 3500,
    ])
  })

  it('a pause of throttleTime follows each execution, however long it took', async () => {
    const options = { executionDuration: 3000 }
    // The second call comes during the first execution, which ends at 4000
    expect(
      await getStarts(
        [
          [0, run],
          [1500, run],
        ],
        options,
      ),
    ).toEqual([1000, 5000])
    // Here it comes after that end, so the time counts from the call
    expect(
      await getStarts(
        [
          [0, run],
          [4500, run],
        ],
        options,
      ),
    ).toEqual([1000, 5500])
  })

  it('calls that keep coming put an execution off for throttleTimeMax at most', async () => {
    // The first series begins at 0, the second one at 3200, and the last call comes at 6800
    expect(
      await getStarts(runEvery(400, 0, 6800), { throttleTimeMax: 3000 }),
    ).toEqual([3000, 6200, 7800])
    // The first execution lasts from 1500 to 3500. The calls after its start begin the second series, but the time counts from
    // its end
    expect(
      await getStarts(runEvery(400, 0, 4400), {
        throttleTimeMax: 1500,
        executionDuration: 2000,
      }),
    ).toEqual([1500, 5000])
    // Together with throttleTimeMax, throttleTime can be Infinity
    expect(
      await getStarts([[0, run]], {
        throttleTime: Infinity,
        throttleTimeMax: 3000,
      }),
    ).toEqual([3000])
  })

  it('of the calls that wait, the smallest throttleTime counts, and the throttleTimeMax of the last one', async () => {
    function runWith(options: ThrottleOptions) {
      return (throttled: ITaskThrottled<null>) => {
        void throttled.run(options)
      }
    }

    // The second call makes the time shorter, and the third one cannot make it longer again
    expect(
      await getStarts([
        [0, run],
        [200, runWith({ throttleTime: 300 })],
        [400, run],
      ]),
    ).toEqual([700])
    expect(
      await getStarts([
        [0, runWith({ throttleTimeMax: 500 })],
        [400, runWith({ throttleTimeMax: 1200 })],
        [1000, runWith({ throttleTimeMax: 1500 })],
      ]),
    ).toEqual([1500])
    // Without it, the limit of the options of the task applies again
    expect(
      await getStarts(
        [
          [0, runWith({ throttleTimeMax: 500 })],
          [400, run],
        ],
        { throttleTimeMax: 1200 },
      ),
    ).toEqual([1200])
    // Infinity turns this limit off
    expect(
      await getStarts(
        [
          [0, run],
          [900, runWith({ throttleTimeMax: Infinity })],
        ],
        { throttleTimeMax: 1200 },
      ),
    ).toEqual([1900])
  })

  it('skipDelay() ends the wait, also when a run() comes right before or after it', async () => {
    expect(
      await getStarts([
        [0, run],
        [300, throttled => throttled.skipDelay()],
      ]),
    ).toEqual([300])
    expect(
      await getStarts([
        [
          0,
          throttled => {
            run(throttled)
            throttled.skipDelay()
            run(throttled)
          },
        ],
      ]),
    ).toEqual([0])
  })

  it('skipDelay() during an execution removes the wait of the next one that a run() has planned', async () => {
    expect(
      await getStarts([
        [0, runImmediate],
        [
          50,
          throttled => {
            run(throttled)
            throttled.skipDelay()
          },
        ],
      ]),
    ).toEqual([0, 100])
  })

  it('skipDelay() with no execution planned starts none, and a later run() still waits', async () => {
    function skipDelayAndRun(throttled: ITaskThrottled<null>): void {
      throttled.skipDelay()
      run(throttled)
    }

    // During the first execution, which lasts until 100, and after it
    expect(
      await getStarts([
        [0, runImmediate],
        [50, skipDelayAndRun],
      ]),
    ).toEqual([0, 1100])
    expect(
      await getStarts([
        [0, runImmediate],
        [500, skipDelayAndRun],
      ]),
    ).toEqual([0, 1500])
  })

  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute => createTaskThrottled(execute, null).throttled,
      true,
    )
  })

  it('a run() during an execution that other code has started gets an execution of its own, after the pause', async () => {
    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const starts: number[] = []
    const base = createTask(
      async (_, { abortSignal }) => {
        starts.push(clock.time.value() - timeStart)
        await delay(3000, abortSignal, clock)
      },
      null,
      { clock },
    )
    const throttled = new TaskThrottled(base, { throttleTime: 1000, clock })
    void base.run()
    await waitClockTimeMock(clock.time, throttled.run())
    expect(starts).toEqual([0, 4000])
  })

  it('waitIdle() waits also for the execution that waits for its throttle time', async () => {
    const clock = new ClockMock()
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { throttleTime: 1000, clock },
    )
    void throttled.run({ immediate: true })
    void throttled.run()
    await waitClockTimeMock(clock.time, throttled.waitIdle())
    expect(executions).toBe(2)
  })

  it('waitIdle() waits also for the runs that a listener of the status starts', async () => {
    await checkWaitIdle(execute => createTaskThrottled(execute, null).throttled)
  })

  it('skipRerun() cancels the execution that a run() during an execution plans', async () => {
    function getStartsWithSkip(time: number): Promise<number[]> {
      return getStarts([
        [0, runImmediate],
        [50, run],
        [time, throttled => throttled.skipRerun()],
      ])
    }

    // During the first execution, which lasts until 100, and during the wait after it
    expect(await getStartsWithSkip(60)).toEqual([0])
    expect(await getStartsWithSkip(500)).toEqual([0])
  })

  it('skipRerun() also cancels a rerun of the task that it wraps', async () => {
    let executions = 0
    const { rerun, throttled } = createTaskThrottled(() => {
      executions++
    }, null)
    const promise = throttled.run()
    void rerun.run()
    throttled.skipRerun()
    await promise
    expect(executions).toBe(1)
  })

  it('skipRerun() keeps the first execution of a run that waits for its throttle time', async () => {
    expect(
      await getStarts([
        [0, run],
        [500, throttled => throttled.skipRerun()],
      ]),
    ).toEqual([1000])
  })

  it('skipRerun() after a failed execution rejects the run with the error of that execution', async () => {
    const error = new Error('the failure')
    const { throttled } = createTaskThrottled(
      () => {
        throw error
      },
      null,
      { throttleTime: 60 * 1000, logLevel: LogLevel.none },
    )
    const promise = throttled.run({ immediate: true })
    void throttled.run()
    // The first execution fails, and the run waits a minute for the second one
    await waitMicrotasks()
    throttled.skipRerun()
    await expect(promise).rejects.toBe(error)
  })

  it('skipRerun() ends the run with the outcome of its own last execution, never with one that another caller started', async () => {
    let executions = 0
    const { rerun, throttled } = createTaskThrottled(
      () => {
        executions++
        if (executions === 2) {
          throw new Error('the failure for the other caller')
        }
        return executions
      },
      null,
      { throttleTime: 60 * 1000, logLevel: LogLevel.none },
    )
    const promise = throttled.run({ immediate: true })
    void throttled.run()
    // The first execution succeeds, and the run waits a minute for the next one
    await waitMicrotasks()
    await expect(rerun.run()).rejects.toThrow(
      'the failure for the other caller',
    )
    throttled.skipRerun()
    expect(await promise).toBe(1)
  })

  it('a throttle time that no timer can wait rejects its run with the error of the timer, and a later run() executes', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const clock = new ClockMock()
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { clock },
    )

    const time = clock.time.value()
    let timeReads = 0
    vi.spyOn(clock.time, 'value').mockImplementation(() => {
      timeReads++
      if (timeReads > 100) {
        // Ends a run that starts the failed wait again and again, which would never let this test go on
        throttled.abort()
      }
      return time
    })
    const error: unknown = await throttled
      .run({ throttleTime: NaN })
      .catch((reason: unknown) => reason)
    expect(error).toEqual(
      new TypeError('[delay] milliseconds (NaN) should be a finite number'),
    )
    expect(consoleError.mock.calls).toEqual([
      ['[TaskThrottled] the wait for the throttle time failed', error],
    ])
    expect(executions).toBe(0)
    await throttled.run()
    expect(executions).toBe(1)
  })

  it('skipDelay() and a run() with immediate remove the wait of the task that it wraps, during that wait and during the execution before it', async () => {
    await checkSkipDelayInner(
      (repeated, clock) => new TaskThrottled(repeated, { clock }),
    )
  })

  it('abort() during the wait for the throttle time rejects the run with the abort reason', async () => {
    let executions = 0
    const { throttled } = createTaskThrottled(
      () => {
        executions++
      },
      null,
      { throttleTime: 60 * 1000 },
    )
    const promise = throttled.run()
    const reason = new Error('the abort reason')
    throttled.abort(reason)
    await expect(promise).rejects.toBe(reason)
    expect(executions).toBe(0)
  })

  it('the option abortSignal ends also the wait for an execution that other code has started', async () => {
    const base = createTask(() => new Promise<void>(EMPTY_FUNC), null)
    const abortController = new AbortControllerFast()
    const throttled = new TaskThrottled(base, {
      abortSignal: abortController.signal,
    })
    void base.run()
    const promise = throttled.run()
    const reason = new Error('the abort reason')
    abortController.abort(reason)
    await expect(promise).rejects.toBe(reason)
  })

  it('abort() during an execution rejects the run with the abort reason, whether this execution succeeds or fails after it', async () => {
    const reason = new Error('the abort reason')

    async function checkAbort(func: () => Promise<void>): Promise<void> {
      const { throttled } = createTaskThrottled(func, null, {
        logLevel: LogLevel.none,
      })
      const promise = throttled.run()
      throttled.abort(reason)
      await expect(promise).rejects.toBe(reason)
    }

    await checkAbort(() => Promise.resolve())
    await checkAbort(() => Promise.reject(new Error('the failure')))
  })

  it('abort() cancels the execution that a run() before it waits for, and a run() after it gets an execution', async () => {
    await checkAbortDuringRun(
      func =>
        createTaskThrottled(func, null, { logLevel: LogLevel.none }).throttled,
    )
  })
})
