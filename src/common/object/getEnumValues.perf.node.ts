import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { getEnumValues } from './getEnumValues'

describe('getEnumValues perf', () => {
  // Each call gets another enum, as callers pass the enums of their own types
  const ENUMS_COUNT = 16
  const MEMBERS_COUNT = 8
  // The objects that TypeScript emits for numeric enums, where each member also maps its value back to its name
  const NUMERIC_ENUMS = Array.from({ length: ENUMS_COUNT }, (_, i) => {
    const enumObject: Record<string, unknown> = {}
    for (let j = 0; j < MEMBERS_COUNT; j++) {
      const name = `Member${i}x${j}`
      enumObject[name] = j
      enumObject[j] = name
    }
    return enumObject
  })
  const STRING_ENUMS = Array.from({ length: ENUMS_COUNT }, (_, i) => {
    const enumObject: Record<string, unknown> = {}
    for (let j = 0; j < MEMBERS_COUNT; j++) {
      enumObject[`Member${i}x${j}`] = `value${i}x${j}`
    }
    return enumObject
  })
  // A constant options object, as code on a hot path passes it, with a filter that keeps half of the values
  const OPTIONS_FILTER = {
    filter: (value: unknown) => typeof value === 'number' && value % 2 === 0,
  }
  // A call reads every member of an enum, so each measured function makes many calls against the step of the counter
  const CALLS_COUNT = 100

  it('getEnumValues on numeric enums, string enums, and numeric enums with a filter', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = getEnumValues
    // The callers keep each list, to pick a value from it or to build a set of it
    let output: unknown = null
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(NUMERIC_ENUMS[i % ENUMS_COUNT])
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(STRING_ENUMS[i % ENUMS_COUNT])
          }
        },
        () => {
          for (let i = 0; i < CALLS_COUNT; i++) {
            output = target(NUMERIC_ENUMS[i % ENUMS_COUNT], OPTIONS_FILTER)
          }
        },
      ],
    })
    console.log(
      '[test][getEnumValues] measured numeric enums, string enums, and numeric enums with a filter' +
        `\nresult:\n${inspect(result, { depth: null })}\noutput: ${typeof output}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [139281 +/- 6204, 58352 +/- 4778, 148434 +/- 7634]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [43200 +/- 0, 29600 +/- 0, 43200 +/- 0]
  })
})
