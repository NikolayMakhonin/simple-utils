import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { converterTypedJson } from './converterTypedJson'

describe('converterTypedJson perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  it('to and from with settings, with values that JSON cannot hold, and with 100 bytes', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the functions directly
    const { to, from } = converterTypedJson
    // The test puts the result of each call here, so that the engine cannot skip the work of a call
    let output: unknown = null

    function createRepeatedCall(
      convert: (value: unknown) => unknown,
      value: unknown,
    ) {
      return () => {
        for (let i = 0; i < CALLS_COUNT; i++) {
          output = convert(value)
        }
      }
    }

    // The settings of an app, which JSON holds
    const settings = {
      theme: 'dark',
      font: { family: 'serif', size: 12 },
      columns: ['name', 'size'],
      isOpened: true,
    }
    const special = {
      limit: Infinity,
      filter: undefined,
      date: new Date(0),
      ids: new Set([1, 2, 3]),
    }
    const bytes = new Uint8Array(100)
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(to, settings),
        createRepeatedCall(from, to(settings)),
        createRepeatedCall(to, special),
        createRepeatedCall(from, to(special)),
        createRepeatedCall(to, bytes),
        createRepeatedCall(from, to(bytes)),
      ],
    })
    console.log(
      '[test][converterTypedJson] measured to and from with settings, with values that JSON cannot hold, and with bytes' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [137312 +/- 19186, 118666 +/- 20237, 1165508 +/- 229802, 551582 +/- 117252,
    // 1154307 +/- 41453, 855959 +/- 132847]
    // gc.allocatedBytes.absoluteDiff: [60800 +/- 0, 37600 +/- 0, 93600 +/- 0, 93600 +/- 0, 654224 +/- 0, 202400 +/- 0]
  })
})
