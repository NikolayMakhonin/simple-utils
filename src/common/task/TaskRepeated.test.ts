import { describe, it, expect, vi, afterEach } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeated, TaskRepeated } from './TaskRepeated'
import {
  createTaskThrottled,
  type TaskRunOptionsThrottled,
} from './TaskThrottled'
import { repeatStrategyRetry } from './repeatStrategyRetry'
import { repeatStrategyInterval } from './repeatStrategyInterval'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import { checkAbortDuringRun } from './-test/checkAbortDuringRun'
import type { TaskRepeatStrategyBefore } from './types'

describe('TaskRepeated', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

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
        '[delay] milliseconds must be a finite number: NaN',
      )
      expect(executions).toBe(1)
    }

    await test(NaN)
    await test(() => NaN)
    // Each run logs the error of its delay once
    expect(consoleError.mock.calls.map(o => o[0])).toEqual([
      '[TaskRepeated] the repeat strategy failed',
      '[TaskRepeated] the repeat strategy failed',
    ])
  })

  it('a delay function that rejects when skipDelay() ends its wait lets the loop go on', async () => {
    let executions = 0
    let strategyCalls = 0
    let resolveDelayStart: () => void = null!
    const delayStart = new Promise<void>(resolve => {
      resolveDelayStart = resolve
    })
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        repeatStrategy() {
          strategyCalls++
          if (strategyCalls > 1) {
            return { delay: () => ({ stop: true }) }
          }
          return {
            // Waits as a wait for an event with the abort signal of the delay does, which rejects when the wait ends early
            delay: (status, delayAbortSignal) => {
              resolveDelayStart()
              return delay(60 * 1000, delayAbortSignal)
            },
          }
        },
      },
    )
    const run = repeated.run()
    await delayStart
    repeated.skipDelay()
    await run
    expect(executions).toBe(2)
  })

  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute =>
        createTaskRepeated(execute, null, {
          // Stops after every execution, so that exclusively the second call can bring a second execution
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

  it('skipRerun() cancels the execution that a run() during a run waits for', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        // Stops after every execution, so that exclusively the second call can bring a second execution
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
        // Stops after every execution, so an execution beyond the first is one out of turn
        repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
      },
    )
    expect(await repeated.run({ immediate: true })).toBe(1)
    expect(executions).toBe(1)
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
            // The first run stops twice: after its execution,
            // and in the new loop that the call of run() during the execution gets
            return { stop: true }
          }
          // The next run waits before its execution
          return {
            skipRun: true,
            delay(status, delayAbortSignal) {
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
    const clock = new ClockMock()
    const executionTimes: number[] = []
    const { throttled } = createTaskThrottled(
      () => {
        executionTimes.push(clock.time.value())
      },
      null,
      { throttleTime: 1000, clock },
    )
    let strategyCalls = 0
    const repeated = new TaskRepeated<null, void, TaskRunOptionsThrottled>(
      throttled,
      {
        clock,
        // Two executions, then a stop
        repeatStrategy: () => {
          strategyCalls++
          return strategyCalls > 2 ? { stop: true } : { delay: -1 }
        },
      },
    )
    const timeStart = clock.time.value()
    await waitClockTimeMock(clock.time, repeated.run({ immediate: true }))
    // The immediate of the call skips the throttle time exclusively for the first execution
    expect(executionTimes).toEqual([timeStart, timeStart + 1000])
  })

  it('abort() during a wait ends the run, which rejects with the abort reason', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      { repeatStrategy: () => ({ delay: 60 * 1000 }) },
    )
    const run = repeated.run()
    // The loop executes, then waits a minute
    await waitMicrotasks()
    const reason = new Error('the abort reason')
    repeated.abort(reason)
    await expect(run).rejects.toBe(reason)
    expect(executions).toBe(1)
  })

  it('a stop before the first execution rejects the run with its stopReason', async () => {
    const stopReason = new Error('the stop reason')
    const { repeated } = createTaskRepeated(() => 1, null, {
      repeatStrategy: () => ({ stop: true, stopReason }),
    })
    await expect(repeated.run()).rejects.toBe(stopReason)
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
    expect(executionsAtTimer).not.toBe(null)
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
          // Stops after every execution, so that exclusively a call of run() can bring another execution
          repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
          logLevel: LogLevel.none,
        }).repeated,
    )
  })
})
