import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

describe('globGitIgnoreToPicomatch perf', () => {
  // Each call gets another pattern, as the lines of a .gitignore file differ
  const PATTERNS_COUNT = 16

  function createPatterns(getPattern: (index: number) => string) {
    return Array.from({ length: PATTERNS_COUNT }, (_, index) =>
      getPattern(index),
    )
  }

  const PATTERNS_LEADING_SLASH = createPatterns(index => `/build${index}`)
  const PATTERNS_MIDDLE_SLASH = createPatterns(index => `doc${index}/frotz`)
  const PATTERNS_NO_SLASH = createPatterns(index => `*.log${index}`)
  const PATTERNS_TRAILING_SLASH = createPatterns(index => `cache${index}/`)
  const PATTERNS_NEGATED = createPatterns(index => `!keep${index}.log`)
  // The test looks a result up as a use of the string
  const RESULTS = new Set(
    [
      ...PATTERNS_LEADING_SLASH,
      ...PATTERNS_MIDDLE_SLASH,
      ...PATTERNS_NO_SLASH,
      ...PATTERNS_TRAILING_SLASH,
      ...PATTERNS_NEGATED,
    ].map(o => globGitIgnoreToPicomatch(o)),
  )
  // A call lasts a few steps of the counter, so each measured function makes many calls
  const CALLS_COUNT = 100

  function createRepeatedCall(patterns: string[]) {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = globGitIgnoreToPicomatch
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (RESULTS.has(target(patterns[i % PATTERNS_COUNT]))) {
          count++
        }
      }
      return count
    }
  }

  it('patterns with a leading slash, a slash in the middle, no slash, a trailing slash, and a negation', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(PATTERNS_LEADING_SLASH),
        createRepeatedCall(PATTERNS_MIDDLE_SLASH),
        createRepeatedCall(PATTERNS_NO_SLASH),
        createRepeatedCall(PATTERNS_TRAILING_SLASH),
        createRepeatedCall(PATTERNS_NEGATED),
      ],
    })
    console.log(
      '[test][globGitIgnoreToPicomatch] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [13611 +/- 1833, 5625 +/- 215, 16539 +/- 2016, 16431 +/- 1149, 60893 +/- 4012]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [2400 +/- 0, 0 +/- 0, 3200 +/- 0, 3200 +/- 0, 12800 +/- 0]
  })
})
