import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { LogLevel } from 'src/common/debug'
import { repeatStrategyRetry } from './repeatStrategyRetry'
import { createTask } from './TaskBase'
import { createTaskRepeated } from './TaskRepeated'
import { createTaskThrottled } from './TaskThrottled'

describe('task perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  // The test puts the result of each call here, so that the engine cannot skip the work of a call
  let output: unknown = null

  function func() {
    return Promise.resolve(1)
  }

  // The strategy lets the function run once
  const optionsRepeated = { repeatStrategy: () => null }

  it('the creation of a base task, and of the three tasks of a throttled and of a repeated one', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const targetBase = createTask
    const targetThrottled = createTaskThrottled
    const targetRepeated = createTaskRepeated
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = targetBase(func, null)
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = targetThrottled(func, null)
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = targetRepeated(func, null, optionsRepeated)
          }
        },
      ],
    })
    console.log(
      '[test][task] measured the creation of a base, a throttled, and a repeated task' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
  })

  it('a run of each kind of task, of a base task with a listener, and of one whose function fails', async () => {
    const { base, rerun, throttled } = createTaskThrottled(func, null)
    const { repeated } = createTaskRepeated(func, null, optionsRepeated)
    const repeatedRetry = createTaskRepeated(func, null, {
      repeatStrategy: repeatStrategyRetry({ delays: null }),
    }).repeated
    let isExecutionFirst = false
    // Each run executes the function twice. The first execution removes the wait between the two
    const repeatedTwice = createTaskRepeated(
      () => {
        isExecutionFirst = !isExecutionFirst
        if (isExecutionFirst) {
          repeatedTwice.skipDelay()
        }
        return func()
      },
      null,
      {
        // It is called before each execution, so the value still belongs to the one before
        repeatStrategy: () => (isExecutionFirst ? null : { delay: 60_000 }),
      },
    ).repeated
    const baseWithListener = createTask(func, null)
    baseWithListener.subscribe(status => {
      output = status
    })
    const error = new Error('error')
    const baseFailing = createTask(() => Promise.reject(error), null, {
      logLevel: LogLevel.none,
    })

    function createRuns(task: { run: () => Promise<number> }) {
      return async () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          output = await task.run()
        }
      }
    }

    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRuns(base),
        createRuns(rerun),
        createRuns(throttled),
        createRuns(repeated),
        createRuns(repeatedRetry),
        createRuns(repeatedTwice),
        createRuns(baseWithListener),
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            try {
              await baseFailing.run()
            } catch (caught) {
              output = caught
            }
          }
        },
      ],
    })
    console.log(
      '[test][task] measured a run of a base, a rerun, a throttled, and a repeated task, of a repeated one with the retry strategy' +
        ' and of one that waits between two executions, of a base task with a listener, and of a failing one' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
  })
})
