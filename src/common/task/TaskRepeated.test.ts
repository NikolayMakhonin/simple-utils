import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { describe, it, expect, expectTypeOf, vi, afterEach } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { abortSignalToPromise } from 'src/common/async/abort/abortSignalToPromise'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { Subject, waitObservable } from 'src/common/rx'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { ClockMock } from 'src/common/time/clock'
import {
  createTaskRepeated,
  type CreateTaskRepeatedResult,
  type ITaskRepeated,
  TaskRepeated,
} from './TaskRepeated'
import {
  createTaskThrottled,
  type TaskRunOptionsThrottled,
} from './TaskThrottled'
import { repeatStrategyRetry } from './repeatStrategyRetry'
import { repeatStrategyInterval } from './repeatStrategyInterval'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkSkipDelayInner } from './-test/checkSkipDelayInner'
import { checkAbortDuringRun } from './-test/checkAbortDuringRun'
import { checkWaitIdle } from './-test/checkWaitIdle'
import { getExecutionTimes, type TaskCall } from './-test/getExecutionTimes'
import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyAfter,
  TaskRepeatStrategyBefore,
} from './types'

describe('TaskRepeated', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /**
   * Makes calls on a repeated task that wraps a task throttled by a second,
   * and checks the times of the executions, counted on a mock clock from the start of the test
   */
  async function testOverThrottled(
    repeatStrategy: TaskRepeatStrategy<void>,
    callRun: (
      repeated: TaskRepeated<null, void, TaskRunOptionsThrottled>,
    ) => Promise<void>,
    expected: number[],
  ): Promise<void> {
    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const executionTimes: number[] = []
    const { throttled } = createTaskThrottled(
      () => {
        executionTimes.push(clock.time.value() - timeStart)
      },
      null,
      { throttleTime: 1000, clock },
    )
    const repeated = new TaskRepeated<null, void, TaskRunOptionsThrottled>(
      throttled,
      { clock, repeatStrategy },
    )
    await waitClockTimeMock(clock.time, callRun(repeated))
    expect(executionTimes).toEqual(expected)
  }

  /**
   * Checks that a call removes the wait before the next execution of a repeated task, and no later wait,
   * at every moment at which the call can come.
   * An execution takes a second, and the task repeats a minute after it
   */
  async function testDelaySkipped(call: TaskCall['call']): Promise<void> {
    // Another caller executes the wrapped task during the wait, and then the wait begins anew
    const runOther: TaskCall = {
      time: 30 * 1000,
      call: ({ rerun }) => {
        void rerun.run()
      },
    }
    // Another caller executes the wrapped task as soon as the execution in progress ends.
    // A listener of the status does it before the repeated task can go on
    const runOtherAtOnce: TaskCall = {
      time: 500,
      call: ({ rerun }) => {
        const unsubscribe = rerun.subscribe(({ isRunning }) => {
          if (!isRunning) {
            unsubscribe()
            void rerun.run()
          }
        })
      },
    }
    // Makes the call at the start of the second execution.
    // This listener of the status subscribes before the wait begins, so it gets that start before the repeated task does
    const callAtStartSecond: TaskCall = {
      time: 500,
      call: tasks => {
        tasks.rerun.subscribe(({ isRunning, totalStarts }) => {
          if (isRunning && totalStarts === 2) {
            call(tasks)
          }
        })
      },
    }
    await testEachDelayKind(test)

    async function test(repeatStrategy: TaskRepeatStrategy): Promise<void> {
      function getTimes(
        calls: TaskCall[],
        isSuccessList: boolean[] = [true, true, true],
      ): Promise<number[]> {
        return getExecutionTimes(isSuccessList, repeatStrategy, {
          executionDuration: 1000,
          calls,
        })
      }

      expect({
        duringExecution: await getTimes([{ time: 500, call }]),
        duringExecutionTwice: await getTimes([
          { time: 500, call },
          { time: 600, call },
        ]),
        duringExecutionBeforeOtherAtOnce: await getTimes([
          runOtherAtOnce,
          { time: 600, call },
        ]),
        atStartExecutionOtherAtOnce: await getTimes([
          runOtherAtOnce,
          callAtStartSecond,
        ]),
        duringExecutionOtherAtOnce: await getTimes([
          runOtherAtOnce,
          { time: 1500, call },
        ]),
        duringWait: await getTimes([{ time: 30 * 1000, call }]),
        duringWaitTwice: await getTimes([
          {
            time: 30 * 1000,
            call: tasks => {
              call(tasks)
              // The first call has ended the wait, and the execution after it has not started yet
              call(tasks)
            },
          },
        ]),
        atStartExecutionOther: await getTimes([runOther, callAtStartSecond]),
        duringExecutionOther: await getTimes([
          runOther,
          { time: 30 * 1000 + 500, call },
        ]),
        duringExecutionOtherBeforeOtherAtOnce: await getTimes(
          [
            runOther,
            { ...runOtherAtOnce, time: 30 * 1000 + 100 },
            { time: 30 * 1000 + 500, call },
          ],
          [true, true, true, true],
        ),
        duringWaitAfterExecutionOther: await getTimes([
          runOther,
          { time: 40 * 1000, call },
        ]),
      }).toEqual({
        duringExecution: [0, 1000, 62 * 1000],
        duringExecutionTwice: [0, 1000, 62 * 1000],
        duringExecutionBeforeOtherAtOnce: [0, 1000, 62 * 1000],
        atStartExecutionOtherAtOnce: [0, 1000, 2000],
        duringExecutionOtherAtOnce: [0, 1000, 2000],
        duringWait: [0, 30 * 1000, 91 * 1000],
        duringWaitTwice: [0, 30 * 1000, 91 * 1000],
        atStartExecutionOther: [0, 30 * 1000, 31 * 1000],
        duringExecutionOther: [0, 30 * 1000, 31 * 1000],
        duringExecutionOtherBeforeOtherAtOnce: [
          0,
          30 * 1000,
          31 * 1000,
          92 * 1000,
        ],
        duringWaitAfterExecutionOther: [0, 30 * 1000, 40 * 1000],
      })
    }
  }

  /**
   * Calls test() for each way in which a strategy can repeat a task a minute after its execution:
   * by a number, by a delay function that returns the number, and by a delay function that waits the minute itself
   */
  async function testEachDelayKind(
    test: (repeatStrategy: TaskRepeatStrategy) => Promise<void>,
  ): Promise<void> {
    await test(() => ({ delay: 60 * 1000 }))
    await test(() => ({ delay: () => 60 * 1000 }))
    await test(() => ({
      delay: (status, delayAbortSignal) =>
        delay(60 * 1000, delayAbortSignal, status.clock).then(() => -1),
    }))
  }

  it('a stop before the first execution rejects the run', async () => {
    const { repeated } = createTaskRepeated(() => 1, null, {
      repeatStrategy: () => ({ stop: true }),
    })
    await expect(repeated.run()).rejects.toThrow(
      '[TaskRepeated] stopped before the first execution',
    )
  })

  it('a run ends after an execution for which the strategy decides nothing', async () => {
    async function test(
      strategyResult: null | TaskRepeatStrategyBefore<number>,
    ) {
      let executions = 0
      const { repeated } = createTaskRepeated(
        () => {
          executions++
          return executions
        },
        null,
        {
          // Stops before a third execution, so that the run ends also when strategyResult repeats the task
          repeatStrategy: () =>
            executions < 2 ? strategyResult : { stop: true },
        },
      )
      expect(await repeated.run()).toBe(1)
    }

    await test(null)
    await test({})
    await test({ delay: null })
    await test({ delay: () => null })
    await test({ delay: () => ({ delay: null }) })
    await test({ delay: () => ({ stop: false }) })
  })

  it('a delay of NaN rejects the run after the first execution', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    async function test(
      strategyDelay: TaskRepeatStrategyBefore<number>['delay'],
    ) {
      let executions = 0
      let strategyCalls = 0
      const { repeated } = createTaskRepeated(
        () => {
          executions++
          return executions
        },
        null,
        {
          // The stop after 3 calls ends the run if a NaN delay does not reject it
          repeatStrategy() {
            strategyCalls++
            if (strategyCalls > 3) {
              return { stop: true }
            }
            return { delay: strategyDelay }
          },
        },
      )
      await expect(repeated.run()).rejects.toThrow(
        '[delay] milliseconds (NaN) should be a finite number',
      )
      expect(executions).toBe(1)
    }

    await test(NaN)
    await test(() => NaN)
    // Each run logs the error of its delay once
    expect(consoleError.mock.calls.map(o => String(o[0]))).toEqual([
      '[TaskRepeated] the repeat strategy failed',
      '[TaskRepeated] the repeat strategy failed',
    ])
  })

  it('skipDelay() removes the wait before the next execution, whatever the task does at that moment', async () => {
    await testDelaySkipped(({ repeated }) => {
      repeated.skipDelay()
    })
  })

  it('skipDelay() removes one wait, also when the strategy puts two waits before an execution', async () => {
    async function test(time: number, expected: number[]): Promise<void> {
      let strategyCalls = 0
      expect(
        await getExecutionTimes(
          [true, true],
          () => {
            strategyCalls++
            // The second call skips its execution, so that a second wait follows the first one
            return { skipRun: strategyCalls === 2, delay: 60 * 1000 }
          },
          {
            executionDuration: 1000,
            calls: [
              {
                time,
                call: ({ repeated }) => {
                  repeated.skipDelay()
                },
              },
            ],
          },
        ),
      ).toEqual(expected)
    }

    // The call comes during the first execution, and then during the first wait
    await test(500, [0, 61 * 1000])
    await test(30 * 1000, [0, 90 * 1000])
  })

  it('a delay of -1 is no wait, so a skipDelay() before it removes the next real wait', async () => {
    let strategyCalls = 0
    expect(
      await getExecutionTimes(
        [true, true],
        () => {
          strategyCalls++
          // The second call skips its execution, so that a wait of a minute comes before the second execution
          return strategyCalls === 1
            ? { delay: -1 }
            : { skipRun: strategyCalls === 2, delay: 60 * 1000 }
        },
        {
          executionDuration: 1000,
          calls: [
            {
              time: 500,
              call: ({ repeated }) => {
                repeated.skipDelay()
              },
            },
          ],
        },
      ),
    ).toEqual([0, 1000])
  })

  it('skipDelay() during an execution removes also the timer of a delay of 0 after it', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        if (executions === 1) {
          repeated.skipDelay()
        }
      },
      null,
      {
        // Nothing advances this clock, so none of its timers ends
        clock: new ClockMock(),
        repeatStrategy: () => (executions === 0 ? { delay: 0 } : null),
      },
    )
    void repeated.run()
    await waitMicrotasks()
    expect(executions).toBe(2)
  })

  it('skipDelay() with no execution planned starts none, and a later run() still waits', async () => {
    let strategyCalls = 0
    await testOverThrottled(
      // Puts a wait of two seconds before the only execution of the run
      () => {
        strategyCalls++
        return strategyCalls === 1 ? { skipRun: true, delay: 2000 } : null
      },
      repeated => {
        repeated.skipDelay()
        return repeated.run()
      },
      // The throttled task then waits for another second
      [3000],
    )
  })

  it('a skipDelay() before an abort() never shortens a wait of a run() after it', async () => {
    let strategyCalls = 0
    await testOverThrottled(
      // Puts a wait of two seconds before the execution of the run() after the abort
      () => {
        strategyCalls++
        return strategyCalls === 2 ? { skipRun: true, delay: 2000 } : null
      },
      repeated => {
        void repeated.run()
        repeated.skipDelay()
        repeated.abort()
        return repeated.run()
      },
      // The throttled task then waits for another second. The abort has come before the first execution
      [3000],
    )
  })

  it('a run() with immediate removes the wait before the next execution, whatever the task does at that moment', async () => {
    await testDelaySkipped(({ repeated }) => {
      void repeated.run({ immediate: true })
    })
  })

  it('skipRerun() never brings back the wait that skipDelay() or a run() with immediate removed', async () => {
    async function test(call: TaskCall['call']): Promise<void> {
      function getTimes(time: number): Promise<number[]> {
        return getExecutionTimes([true, true], () => ({ delay: 60 * 1000 }), {
          executionDuration: 1000,
          calls: [
            {
              time,
              call: tasks => {
                call(tasks)
                tasks.repeated.skipRerun()
              },
            },
          ],
        })
      }

      // During the first execution, and during the wait after it
      expect(await getTimes(500)).toEqual([0, 1000])
      expect(await getTimes(30 * 1000)).toEqual([0, 30 * 1000])
    }

    await test(({ repeated }) => {
      repeated.skipDelay()
    })
    await test(({ repeated }) => {
      void repeated.run({ immediate: true })
    })
  })

  it('skipDelay() and a run() with immediate remove the wait of the task that it wraps, during that wait and during the execution before it', async () => {
    await checkSkipDelayInner(
      (repeated, clock) =>
        new TaskRepeated(repeated, {
          clock,
          // Decides nothing, so that each run executes the wrapped task once
          repeatStrategy: () => null,
        }),
    )
  })

  it('skipRepeat() ends also the repetition of the task that it wraps', async () => {
    let executions = 0
    const { repeated: repeatedInner } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      // Repeats the task twice, so that its run ends also when nothing ends the repetition
      { repeatStrategy: () => ({ delay: executions < 2 ? -1 : null }) },
    )
    const repeated = new TaskRepeated(repeatedInner, {
      repeatStrategy: () => null,
    })
    const run = repeated.run()
    repeated.skipRepeat()
    await run
    expect(executions).toBe(1)
  })

  it('skipRepeat() right after a run() ends the repetition with the execution that this run() waits for', async () => {
    function getTimes(time: number): Promise<number[]> {
      return getExecutionTimes(
        [true, true, true],
        () => ({ delay: 60 * 1000 }),
        {
          executionDuration: 1000,
          calls: [
            {
              time,
              call: ({ repeated }) => {
                void repeated.run()
                repeated.skipRepeat()
              },
            },
          ],
        },
      )
    }

    // During the first execution, and during the wait after it
    expect(await getTimes(500)).toEqual([0, 1000])
    expect(await getTimes(30 * 1000)).toEqual([0, 30 * 1000])
  })

  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute =>
        createTaskRepeated(execute, null, {
          // Stops after each execution, so only the second call can bring a second one
          repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
        }).repeated,
      true,
    )
  })

  it('a run() during an execution that another caller started gets an execution that starts after it', async () => {
    let executions = 0
    let strategyCalls = 0
    const { rerun, repeated } = createTaskRepeated(
      async () => {
        executions++
        // The execution ends after a microtask, so that the call of repeated.run() comes during it
        await Promise.resolve()
        return executions
      },
      null,
      {
        // Decides nothing, so that the run ends after one execution of its own
        repeatStrategy: () => {
          strategyCalls++
          return null
        },
      },
    )
    const runOther = rerun.run()
    expect(await repeated.run()).toBe(2)
    expect(await runOther).toBe(1)
    expect(strategyCalls).toBe(1)
  })

  it('skipRepeat() right after a run() during an execution that other code started leaves this run() its own execution', async () => {
    let executions = 0
    const { rerun, repeated } = createTaskRepeated(
      async () => {
        executions++
        await waitMicrotasks()
        return executions
      },
      null,
      // The end after 5 executions is only for the case that nothing else ends the repetition
      { repeatStrategy: () => (executions < 5 ? { delay: -1 } : null) },
    )
    void rerun.run()
    const run = repeated.run()
    repeated.skipRepeat()
    expect(await run).toBe(2)
  })

  it('after an execution that another caller makes during a wait or right before it, the whole wait begins at the end of that execution', async () => {
    async function test(repeatStrategy: TaskRepeatStrategy): Promise<void> {
      const isSuccessList = [true, true, true]
      const duringWait: TaskCall = {
        time: 30 * 1000,
        call: ({ rerun }) => {
          void rerun.run()
        },
      }
      const rightBeforeWait: TaskCall = {
        time: 500,
        call: ({ rerun }) => {
          void rerun.waitIdle().then(() => rerun.run())
        },
      }
      expect({
        duringWait: await getExecutionTimes(isSuccessList, repeatStrategy, {
          executionDuration: 1000,
          calls: [duringWait],
        }),
        duringWaitEndsAtOnce: await getExecutionTimes(
          isSuccessList,
          repeatStrategy,
          { calls: [duringWait] },
        ),
        duringWaitTwiceInARow: await getExecutionTimes(
          [true, true, true, true],
          repeatStrategy,
          {
            executionDuration: 1000,
            calls: [
              {
                time: 30 * 1000,
                call: ({ rerun }) => {
                  void rerun.run()
                  void rerun.waitIdle().then(() => rerun.run())
                },
              },
            ],
          },
        ),
        rightBeforeWait: await getExecutionTimes(
          isSuccessList,
          repeatStrategy,
          { executionDuration: 1000, calls: [rightBeforeWait] },
        ),
      }).toEqual({
        duringWait: [0, 30 * 1000, 91 * 1000],
        duringWaitEndsAtOnce: [0, 30 * 1000, 90 * 1000],
        duringWaitTwiceInARow: [0, 30 * 1000, 31 * 1000, 92 * 1000],
        rightBeforeWait: [0, 1000, 62 * 1000],
      })
    }

    await testEachDelayKind(test)
  })

  it('a delay function that waits for an event takes the first event after an execution that another caller makes during its wait', async () => {
    const events = new Subject()
    expect(
      await getExecutionTimes(
        [true, true, true],
        () => ({
          delay: async (_status, delayAbortSignal) => {
            await waitObservable(events, null, delayAbortSignal)
            return -1
          },
        }),
        {
          executionDuration: 1000,
          calls: [
            {
              time: 30 * 1000,
              call: ({ rerun }) => {
                void rerun.run()
              },
            },
            {
              time: 40 * 1000,
              call: () => {
                void events.emit()
              },
            },
            {
              // Ends the run also when the event before it started no execution
              time: 100 * 1000,
              call: () => {
                void events.emit()
              },
            },
          ],
        },
      ),
    ).toEqual([0, 30 * 1000, 40 * 1000])
  })

  it('the signal of a delay function is aborted after the wait, and from the start if other code has already started an execution', async () => {
    const signals: IAbortSignalFast[] = []
    const abortedAtCalls: boolean[] = []
    const { rerun, repeated } = createTaskRepeated(() => {}, null, {
      repeatStrategy: () => ({
        delay(_status, delayAbortSignal) {
          signals.push(delayAbortSignal)
          abortedAtCalls.push(delayAbortSignal.aborted)
          // The second call ends the repetition
          return signals.length === 1 ? -1 : null
        },
      }),
    })
    // Starts another execution as soon as the first one ends, so before the first call of the delay function
    const unsubscribe = rerun.subscribe(({ timeLastEnd }) => {
      if (timeLastEnd != null) {
        unsubscribe()
        void rerun.run()
      }
    })
    await repeated.run()
    expect(abortedAtCalls).toEqual([true, false])
    expect(signals.map(o => o.aborted)).toEqual([true, true])
    expect(() => {
      signals[1].throwIfAborted()
    }).toThrow('[TaskRepeated] the wait before the next execution has ended')
  })

  it('the waits of a run leave no subscription to the wrapped task and to the abort signal of the options', async () => {
    async function test(
      strategyDelay: TaskRepeatStrategyBefore['delay'],
    ): Promise<void> {
      const abortSignal = new AbortSignalMock()
      const clock = new ClockMock()
      let executions = 0
      const { repeated } = createTaskRepeated(
        () => {
          executions++
        },
        null,
        {
          abortSignal,
          clock,
          // Two waits, one after each of the first two executions
          repeatStrategy: () =>
            executions < 2 ? { delay: strategyDelay } : null,
        },
      )
      await waitClockTimeMock(clock.time, repeated.run())
      expect(executions).toBe(3)
      // The wrapped task stays subscribed to this signal as long as somebody listens to its status
      expect(abortSignal.subscriptionCount).toBe(0)
    }

    await test(1000)
    await test(() => 1000)
    await test(() => Promise.resolve(1000))
  })

  it('an execution that another caller makes during the wait before a retry ends the retries and the run when it succeeds', async () => {
    let isRunEnded = true
    expect(
      await getExecutionTimes(
        [false, true, true],
        repeatStrategyRetry({ maxRetries: 1, delays: [10 * 1000] }),
        {
          executionDuration: 1000,
          calls: [
            {
              time: 5000,
              call: ({ rerun }) => {
                void rerun.run()
              },
            },
            {
              // The mock clock stops at the end of the run, so this call only comes if the run goes on
              time: 6500,
              call: () => {
                isRunEnded = false
              },
            },
          ],
        },
      ),
    ).toEqual([0, 5000])
    expect(isRunEnded).toBe(true)
  })

  it('a delay function that waits regardless of delayAbortSignal and then ends the repetition is called once, also when another caller executes the task during its wait', async () => {
    async function test(
      delayResult: null | TaskRepeatStrategyAfter,
    ): Promise<void> {
      let delayCalls = 0
      expect(
        await getExecutionTimes(
          [true, true, true],
          () => ({
            delay: async status => {
              delayCalls++
              await delay(5000, null, status.clock)
              return delayResult
            },
          }),
          {
            calls: [
              {
                time: 3000,
                call: ({ rerun }) => {
                  void rerun.run()
                },
              },
            ],
          },
        ),
      ).toEqual([0, 3000])
      expect(delayCalls).toBe(1)
    }

    await test({ stop: true })
    await test(null)
  })

  it('an execution of a second that a listener of the status starts at a failure ends the retries when it succeeds', async () => {
    async function test(repeatStrategy: TaskRepeatStrategy): Promise<void> {
      expect(
        await getExecutionTimes([false, true, true], repeatStrategy, {
          executionDuration: 1000,
          calls: [
            {
              time: 500,
              call: ({ rerun }) => {
                const unsubscribe = rerun.subscribe(status => {
                  if (status.lastHasError) {
                    unsubscribe()
                    void rerun.run()
                  }
                })
              },
            },
          ],
        }),
      ).toEqual([0, 1000])
    }

    await test(repeatStrategyRetry({ maxRetries: 1, delays: [10 * 1000] }))
    // This function ignores delayAbortSignal, so it decides about the retry after the end of that execution
    await test(() => ({
      delay: async status => {
        await delay(5000, null, status.clock)
        return status.lastHasError ? 10 * 1000 : null
      },
    }))
  })

  it('a run whose strategy plans no next execution ends with the result of its own one, also when another caller starts an execution right after it', async () => {
    async function test(repeatStrategy: TaskRepeatStrategy): Promise<void> {
      await testOther(({ rerun }) => {
        void rerun.waitIdle().then(() => rerun.run())
      })
      // The other caller is a listener of the status, which starts its execution during the report of the end
      await testOther(({ rerun }) => {
        const unsubscribe = rerun.subscribe(status => {
          if (status.timeLastEnd != null) {
            unsubscribe()
            void rerun.run()
          }
        })
      })

      async function testOther(
        callOther: (tasks: CreateTaskRepeatedResult<null, number>) => void,
      ): Promise<void> {
        const clock = new ClockMock()
        let executions = 0
        const tasks = createTaskRepeated<null, number>(
          async () => {
            executions++
            const execution = executions
            await delay(1000, null, clock)
            if (execution > 1) {
              throw new Error('the failure for the other caller')
            }
            return execution
          },
          null,
          { clock, repeatStrategy, logLevel: LogLevel.none },
        )
        const run = tasks.repeated.run()
        callOther(tasks)
        expect(await waitClockTimeMock(clock.time, run)).toBe(1)
        // The execution of the other caller has started before the end of the run
        expect(executions).toBe(2)
      }
    }

    await test(() => null)
    await test(() => ({ delay: () => null }))
    await test(() => ({ delay: () => ({ stop: true }) }))
    await test(repeatStrategyRetry({ maxRetries: 1, delays: null }))
  })

  it('skipRerun() cancels the execution that a run() during a run waits for', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        // Stops after each execution, so only the second call can bring a second one
        repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
      },
    )
    const run = repeated.run()
    void repeated.run()
    repeated.skipRerun()
    await run
    expect(executions).toBe(1)
  })

  it('immediate on an idle task executes it once, as a scheduled run does', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        return executions
      },
      null,
      {
        // Stops after each execution, so a second one could only come out of turn
        repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
      },
    )
    expect(await repeated.run({ immediate: true })).toBe(1)
    expect(executions).toBe(1)
  })

  it('immediate on an idle task removes a wait before its first execution, never the wait after it', async () => {
    const options = { runOptions: { immediate: true } }
    expect(
      await getExecutionTimes(
        [true, true],
        () => ({ delay: 60 * 1000 }),
        options,
      ),
    ).toEqual([0, 60 * 1000])

    let strategyCalls = 0
    expect(
      await getExecutionTimes(
        [true, true],
        () => {
          strategyCalls++
          // The first call skips its execution, so that a wait comes before the first execution
          return { skipRun: strategyCalls === 1, delay: 60 * 1000 }
        },
        options,
      ),
    ).toEqual([0, 60 * 1000])
  })

  it('immediate during a run that ends without a wait never ends a wait of the next run', async () => {
    let strategyCalls = 0
    let isDelayAborted: null | boolean = null
    const { repeated } = createTaskRepeated(
      () => {
        if (strategyCalls === 1) {
          void repeated.run({ immediate: true })
        }
      },
      null,
      {
        repeatStrategy() {
          strategyCalls++
          if (strategyCalls === 1) {
            // The execution of the first run, with no wait after it
            return { delay: -1 }
          }
          if (strategyCalls <= 3) {
            // The strategy stops the first run after its execution. Then it is asked once more, because the run() during this
            // execution still waits, and it stops again
            return { stop: true }
          }
          // The next run waits before its execution
          return {
            skipRun: true,
            delay(_status, delayAbortSignal) {
              isDelayAborted = delayAbortSignal.aborted
              return { stop: true }
            },
          }
        },
      },
    )
    await repeated.run()
    // The next run executes nothing, so it rejects
    await expect(repeated.run()).rejects.toThrow(
      '[TaskRepeated] stopped before the first execution',
    )
    expect(strategyCalls).toBe(4)
    expect(isDelayAborted).toBe(false)
  })

  it('passes the options of a call to the task that it wraps once, with the next execution', async () => {
    let strategyCalls = 0
    // The option immediate counts only for the first execution, so the second one waits for the throttle time
    await testOverThrottled(
      // Two executions, then a stop
      () => {
        strategyCalls++
        return strategyCalls > 2 ? { stop: true } : { delay: -1 }
      },
      repeated => repeated.run({ immediate: true }),
      [0, 1000],
    )
  })

  it('the options of a call of run() that gets no execution reach no later execution', async () => {
    await testOverThrottled(
      () => null,
      repeated => {
        void repeated.run()
        void repeated.run({ immediate: true })
        repeated.abort()
        return repeated.run()
      },
      [1000],
    )
    await testOverThrottled(
      () => null,
      repeated => {
        void repeated.run()
        void repeated.run({ immediate: true })
        repeated.skipRerun()
        return repeated.run()
      },
      [0, 1000],
    )

    let isStopped = false
    await testOverThrottled(
      () => ({ stop: isStopped }),
      async repeated => {
        await repeated.run()
        isStopped = true
        await expect(repeated.run({ immediate: true })).rejects.toThrow(
          '[TaskRepeated] stopped before the first execution',
        )
        isStopped = false
        await repeated.run()
      },
      [1000, 2000],
    )
  })

  it('skipRerun() keeps the options of a call whose first execution still waits', async () => {
    let isExecutionDelayed = false
    await testOverThrottled(
      () => (isExecutionDelayed ? { skipRun: true, delay: 10 } : null),
      async repeated => {
        await repeated.run()
        isExecutionDelayed = true
        const run = repeated.run({ throttleTime: 100 })
        isExecutionDelayed = false
        repeated.skipRerun()
        await run
      },
      // The strategy delays the second execution by 10 ms, and then the throttled task by 100 ms
      [1000, 1110],
    )

    const clock = new ClockMock()
    const timeStart = clock.time.value()
    const executionTimes: number[] = []
    let strategyCalls = 0
    const { rerun, repeated } = createTaskRepeated(
      () => {
        executionTimes.push(clock.time.value() - timeStart)
      },
      null,
      {
        clock,
        // Puts a wait of a minute before the first execution of the run. The immediate of the call ends that wait at once
        repeatStrategy: () => {
          strategyCalls++
          return strategyCalls === 1
            ? { skipRun: true, delay: 60 * 1000 }
            : null
        },
      },
    )
    // The run first waits for an execution that another caller started
    void rerun.run()
    const run = repeated.run({ immediate: true })
    repeated.skipRerun()
    await waitClockTimeMock(clock.time, run)
    expect(executionTimes).toEqual([0, 0])
  })

  it('the strategy gets isAborted true after an execution that was aborted', async () => {
    const isAbortedList: boolean[] = []
    const { rerun, repeated } = createTaskRepeated(
      async (_, { abortSignal, isFirst }) => {
        if (isFirst) {
          await abortSignalToPromise(abortSignal)
        }
      },
      null,
      {
        repeatStrategy({ isAborted }) {
          isAbortedList.push(isAborted)
          return isAbortedList.length < 3 ? { delay: -1 } : { stop: true }
        },
        logLevel: LogLevel.none,
      },
    )
    const run = repeated.run()
    // Aborts only the execution in progress. The repeated task itself is not aborted, so it goes on
    rerun.abort()
    await run
    expect(isAbortedList).toEqual([false, true, false])
  })

  it('abort() during a wait ends the run, which rejects with the abort reason', async () => {
    async function test(milliseconds: number): Promise<void> {
      let executions = 0
      const { repeated } = createTaskRepeated(
        () => {
          executions++
        },
        null,
        {
          // Nothing advances this clock, so none of its timers ends
          clock: new ClockMock(),
          repeatStrategy: () => ({ delay: milliseconds }),
        },
      )
      const onReject = vi.fn()
      void repeated.run().catch(onReject)
      // The task calls the function, and then waits
      await waitMicrotasks()
      expect(onReject).not.toHaveBeenCalled()
      const reason = new Error('the abort reason')
      repeated.abort(reason)
      await waitMicrotasks()
      expect(onReject.mock.lastCall?.[0]).toBe(reason)
      expect(executions).toBe(1)
    }

    await test(60 * 1000)
    await test(0)
  })

  it('abort() of a run that still waits for an execution of other code rejects it, and no execution follows', async () => {
    let executions = 0
    const { rerun, repeated } = createTaskRepeated(
      async () => {
        executions++
        await waitMicrotasks()
      },
      null,
      { repeatStrategy: () => null, logLevel: LogLevel.none },
    )
    void rerun.run()
    const run = repeated.run()
    const reason = new Error('the abort reason')
    repeated.abort(reason)
    await expect(run).rejects.toBe(reason)
    expect(executions).toBe(1)
  })

  it('abort() during an execution ends the run also if a callback of the signal throws', async () => {
    const errorCallback = new Error('the error of the callback')
    let executions = 0
    const { repeated } = createTaskRepeated(
      async (_, { abortSignal }) => {
        executions++
        abortSignal.subscribe(() => {
          throw errorCallback
        })
        await waitMicrotasks()
      },
      null,
      {
        repeatStrategy: () => (executions < 3 ? { delay: -1 } : null),
        logLevel: LogLevel.none,
      },
    )
    const run = repeated.run()
    const reason = new Error('the abort reason')
    expect(() => {
      repeated.abort(reason)
    }).toThrow(errorCallback)
    await expect(run).rejects.toBe(reason)
    expect(executions).toBe(1)
  })

  it('a stop before the first execution rejects the run with its stopReason', async () => {
    const stopReason = new Error('the stop reason')
    async function test(decision: TaskRepeatStrategyBefore<number>) {
      const { repeated } = createTaskRepeated(() => 1, null, {
        repeatStrategy: () => decision,
      })
      await expect(repeated.run()).rejects.toBe(stopReason)
    }

    await test({ stop: true, stopReason })
    // Here a delay function stops, after the strategy has left the first execution out
    await test({ skipRun: true, delay: () => ({ stop: true, stopReason }) })
  })

  it('a later run() after a run whose retries ran out retries anew', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        throw new Error('the failure')
      },
      null,
      {
        repeatStrategy: repeatStrategyRetry({ maxRetries: 1, delays: null }),
        logLevel: LogLevel.none,
      },
    )
    await expect(repeated.run()).rejects.toThrow('the failure')
    await expect(repeated.run()).rejects.toThrow('the failure')
    expect(executions).toBe(4)
  })

  it('a run never counts a failure of an execution that another caller made before it', async () => {
    let executions = 0
    const { rerun, repeated } = createTaskRepeated(
      () => {
        executions++
        throw new Error('the failure')
      },
      null,
      {
        repeatStrategy: repeatStrategyRetry({ maxRetries: 1, delays: null }),
        logLevel: LogLevel.none,
      },
    )
    await expect(rerun.run()).rejects.toThrow('the failure')
    // The run executes and retries once
    await expect(repeated.run()).rejects.toThrow('the failure')
    expect(executions).toBe(3)
  })

  it('a run() during a run does not reset the status that the strategy gets', async () => {
    const totalStartsList: number[] = []
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        if (executions === 2) {
          void repeated.run()
        }
      },
      null,
      {
        repeatStrategy({ totalStarts }) {
          totalStartsList.push(totalStarts)
          return totalStarts < 2 ? { delay: -1 } : null
        },
      },
    )
    await repeated.run()
    expect(totalStartsList).toEqual([0, 1, 2])
  })

  it('stopIfFailed stops at a failure of the run in progress, never at one of an earlier run', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        // The first run fails at once, the second one after one success
        if (executions !== 2) {
          throw new Error(`the failure ${executions}`)
        }
      },
      null,
      {
        repeatStrategy: repeatStrategyInterval({
          interval: 0,
          stopIfFailed: true,
        }),
        logLevel: LogLevel.none,
      },
    )
    await expect(repeated.run()).rejects.toThrow('the failure 1')
    await expect(repeated.run()).rejects.toThrow('the failure 3')
    expect(executions).toBe(3)
  })

  it('a run that stops before its first execution rejects, also after an earlier run executed', async () => {
    let strategyCalls = 0
    const { repeated } = createTaskRepeated(() => 1, null, {
      // The first run executes once, every later call of the strategy stops
      repeatStrategy: () => {
        strategyCalls++
        return strategyCalls === 1
          ? { delay: () => ({ stop: true }) }
          : { stop: true }
      },
    })
    expect(await repeated.run()).toBe(1)
    await expect(repeated.run()).rejects.toThrow(
      '[TaskRepeated] stopped before the first execution',
    )
  })

  it('a delay of 0 lets a timer run between executions, as setTimeout(func, 0) does', async () => {
    let executions = 0
    let executionsAtTimer: null | number = null
    setTimeout(() => {
      executionsAtTimer = executions
    }, 0)
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        repeatStrategy: () => (executions >= 3 ? { stop: true } : { delay: 0 }),
      },
    )
    await repeated.run()
    expect(executions).toBe(3)
    expect(executionsAtTimer).not.toBeNull()
  })

  it('logs an error of the repeat strategy once, beside the error of the task function that TaskBase logs', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const errorFunc = new Error('the function error')
    const errorStrategy = new Error('the strategy error')
    let strategyCalls = 0
    const { repeated } = createTaskRepeated(
      () => {
        throw errorFunc
      },
      null,
      {
        repeatStrategy: () => {
          strategyCalls++
          if (strategyCalls > 1) {
            throw errorStrategy
          }
          return { delay: -1 }
        },
      },
    )
    await expect(repeated.run()).rejects.toBe(errorStrategy)
    expect(consoleError.mock.calls).toEqual([
      ['[TaskBase] the task function failed', errorFunc],
      ['[TaskRepeated] the repeat strategy failed', errorStrategy],
    ])
  })

  it('abort() cancels the execution that a run() before it waits for, and a run() after it gets an execution', async () => {
    await checkAbortDuringRun(
      func =>
        createTaskRepeated(func, null, {
          // Stops after each execution, so only a call of run() can bring another one
          repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
          logLevel: LogLevel.none,
        }).repeated,
    )
  })

  it('waitIdle() waits until the repetition has ended', async () => {
    const clock = new ClockMock()
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        clock,
        repeatStrategy: () => (executions < 2 ? { delay: 1000 } : null),
      },
    )
    void repeated.run()
    await waitClockTimeMock(clock.time, repeated.waitIdle())
    expect(executions).toBe(3)
  })

  it('waitIdle() waits also for the runs that a listener of the status starts', async () => {
    await checkWaitIdle(
      execute =>
        createTaskRepeated(execute, null, {
          // Decides nothing, so each run has one execution
          repeatStrategy: () => null,
        }).repeated,
    )
  })

  it('the result has the type that the function gives, also with a strategy for every result', () => {
    const repeatStrategy = repeatStrategyRetry({ delays: null })
    const { repeated } = createTaskRepeated(() => 1, null, { repeatStrategy })
    expectTypeOf(repeated).toEqualTypeOf<ITaskRepeated<null, number>>()
  })
})
