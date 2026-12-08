import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { escapeHtml } from './escapeHtml'

describe('escapeHtml perf', () => {
  // Each call gets another text, as callers escape different texts
  const TEXTS_COUNT = 16
  const TEXTS_PLAIN: (string | null)[] = []
  const TEXTS_SPECIAL: (string | null)[] = []
  const TEXTS_NULL: (string | null)[] = []
  for (let i = 0; i < TEXTS_COUNT; i++) {
    TEXTS_PLAIN.push(`Comment number ${i} of the report`)
    TEXTS_SPECIAL.push(`Tom & Jerry's "show" <${i}>`)
    TEXTS_NULL.push(null)
  }
  // The test looks a result up as a use of the string
  const RESULTS = new Set(
    [...TEXTS_PLAIN, ...TEXTS_SPECIAL].map(o => escapeHtml(o)),
  )
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  function createRepeatedCall(texts: (string | null)[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = escapeHtml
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

  it('escapeHtml on texts without special characters, texts with them, and null', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(TEXTS_PLAIN),
        createRepeatedCall(TEXTS_SPECIAL),
        createRepeatedCall(TEXTS_NULL),
      ],
    })
    console.log(
      '[test][escapeHtml] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [34002 +/- 1004, 164701 +/- 5730, 1026 +/- 0]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [0 +/- 0, 21600 +/- 0, 0 +/- 0]
  })
})
