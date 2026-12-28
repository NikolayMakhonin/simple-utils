import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance, calcPerformanceAsync } from 'rdtsc/node'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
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

  it('the creation of a base task, and of the three tasks of a throttled and of a repeated one, and a run() during a wait of a throttled one', async () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const targetBase = createTask
    const targetThrottled = createTaskThrottled
    const targetRepeated = createTaskRepeated

    const { throttled } = createTaskThrottled(func, null, { throttleTime: 1e9 })
    void throttled.run({ immediate: true })
    void throttled.run()
    // The first execution ends, and the wait before the second one begins
    await waitMicrotasks()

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
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = throttled.run()
          }
        },
      ],
    })
    throttled.abort()
    console.log(
      '[test][task] measured the creation of a base, a throttled, and a repeated task, and a run() during a wait of a throttled one' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [72980 +/- 8897, 250796 +/- 41117, 263094 +/- 40919, 19981 +/- 578]
    // gc.allocatedBytes.absoluteDiff: [156000 +/- 20640, 505683 +/- 62081, 498408 +/- 61886, 1600 +/- 0]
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

    const throttledWaiting = createTaskThrottled(func, null, {
      throttleTime: 60_000,
    }).throttled

    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRuns(base),
        createRuns(rerun),
        createRuns(throttled),
        async () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            const promise = throttledWaiting.run()
            throttledWaiting.skipDelay()
            output = await promise
          }
        },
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
      '[test][task] measured a run of a base, a rerun, and a throttled task, of a throttled one whose wait skipDelay() ends' +
        ', of a repeated task, of one with the retry strategy and of one that waits between two executions' +
        ', of a base task with a listener, and of a failing one' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [272431 +/- 7220, 533747 +/- 23300, 893827 +/- 32868, 1507575 +/- 38219, 1047008 +/- 44375,
    // 1173626 +/- 53946, 2239333 +/- 133551, 307837 +/- 14018, 942706 +/- 13145]
    // gc.allocatedBytes.absoluteDiff: [299909 +/- 14941, 531643 +/- 29796, 829093 +/- 44697, 1197957 +/- 44663,
    // 1006747 +/- 44812, 1162728 +/- 44789, 1997531 +/- 74843, 299909 +/- 14941, 329533 +/- 15010]
  })
})
