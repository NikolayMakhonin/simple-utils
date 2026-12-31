import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { escapeRegExp } from './escapeRegExp'

describe('escapeRegExp perf', () => {
  // Each call gets another text, as callers escape different texts
  const TEXTS_COUNT = 16
  const TEXTS_PLAIN: (string | null)[] = []
  const TEXTS_BACKSLASH: (string | null)[] = []
  const TEXTS_CODE: (string | null)[] = []
  const TEXTS_NULL: (string | null)[] = []
  for (let i = 0; i < TEXTS_COUNT; i++) {
    TEXTS_PLAIN.push(`report_${i}_final`)
    TEXTS_BACKSLASH.push(`report (${i}).final.txt`)
    TEXTS_CODE.push(`${i}-report-final-txt`)
    TEXTS_NULL.push(null)
  }
  // The test looks up every result in this set, so that the engine cannot skip the work of making the result
  const RESULTS = new Set(
    [...TEXTS_PLAIN, ...TEXTS_BACKSLASH, ...TEXTS_CODE].map(o =>
      escapeRegExp(o),
    ),
  )
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(texts: (string | null)[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = escapeRegExp
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        const result = target(texts[i % TEXTS_COUNT])
        if (result != null && RESULTS.has(result)) {
          count++
        }
      }
      return count
    }
  }

  it('escapeRegExp on texts without special characters, texts with those that get a backslash, texts with those that get a code, and null', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(TEXTS_PLAIN),
        createRepeatedCall(TEXTS_BACKSLASH),
        createRepeatedCall(TEXTS_CODE),
        createRepeatedCall(TEXTS_NULL),
      ],
    })
    console.log(
      '[test][escapeRegExp] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [31887 +/- 1461, 154245 +/- 1805, 169127 +/- 332, 1026 +/- 0]
    // gc.allocatedBytes.absoluteDiff: [0 +/- 0, 28288 +/- 0, 38400 +/- 0, 0 +/- 0]
  })
})
