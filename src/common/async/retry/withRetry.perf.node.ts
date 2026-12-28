import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { LogLevel } from 'src/common/debug'
import { repeatStrategyRetry } from 'src/common/task/repeatStrategyRetry'
import { withRetry, type WithRetryOptions } from './withRetry'

describe('withRetry perf', () => {
  // The time is measured in steps of a counter, and calcPerformanceAsync adds the time of an await to each measured
  // function. Each measured function makes many calls, beside which a step and an await are short
  const CALLS_COUNT = 100

  it('a call without a strategy, one that succeeds at once, and one that succeeds at the third try', async () => {
    // The test puts the result of each call here, so that the engine cannot skip the work of a call
    let output: unknown = null

    function createCalls(options: WithRetryOptions<number>) {
      // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
      const target = withRetry
      return async () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          output = await target(options)
        }
      }
    }

    function func() {
      return Promise.resolve(1)
    }

    const error = new Error('error')
    let triesCount = 0
    async function funcThirdTry() {
      triesCount++
      if (triesCount % 3 !== 0) {
        throw error
      }
      return func()
    }

    // With the delay -1, a retry follows without a timer
    const repeatStrategy = repeatStrategyRetry({ delays: [-1] })
    const result = await calcPerformanceAsync({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createCalls({ func }),
        createCalls({ func, repeatStrategy }),
        createCalls({
          func: funcThirdTry,
          repeatStrategy,
          logLevel: LogLevel.none,
        }),
      ],
    })
    console.log(
      '[test][withRetry] measured a call without a strategy, one that succeeds at once, and one that succeeds at the third try' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [997375 +/- 19790, 1113649 +/- 11281, 3971969 +/- 22360]
    // gc.allocatedBytes.absoluteDiff: [1057224 +/- 0, 1197029 +/- 57, 2755336 +/- 0]
  })
})
