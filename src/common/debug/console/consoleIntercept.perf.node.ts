import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import {
  consoleIntercept,
  type ConsoleMessage,
  getConsoleMessages,
} from './consoleIntercept'
import { consoleReplace } from './consoleReplace'

describe('consoleIntercept perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100
  let argsCount = 0

  function countArgs(_console: unknown, _level: string, args: unknown[]) {
    argsCount += args.length
  }

  // Keeps two of the replaced methods and ends both replacements before the measurement, so that the global console
  // prints again. The kept methods still call the handler of consoleIntercept, which prints to countArgs
  function getMethods() {
    const restoreBase = consoleReplace(countArgs)
    const restore = consoleIntercept()
    const { log, error } = console
    restore()
    restoreBase()
    return { log, error }
  }

  it('a dropped call, and a printed one with and without a listener', () => {
    const { log, error } = getMethods()

    function createRepeatedCall(method: (...args: unknown[]) => void) {
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          method('message', i)
        }
        return argsCount
      }
    }

    function listener({ args }: ConsoleMessage) {
      argsCount += args.length
    }

    const errorWithListener = createRepeatedCall((...args) => {
      error(...args)
    })
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(log),
        createRepeatedCall(error),
        () => {
          const unsubscribe = getConsoleMessages().subscribe(listener)
          errorWithListener()
          unsubscribe()
          return argsCount
        },
      ],
    })
    console.log(
      '[test][consoleIntercept] measured a dropped call and printed ones' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [14649 +/- 943, 17206 +/- 1405, 105458 +/- 3529]
    // gc.allocatedBytes.absoluteDiff: [10400 +/- 0, 16800 +/- 0, 30552 +/- 0]
  })
})
