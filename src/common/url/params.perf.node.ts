import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import {
  urlGetBoolean,
  urlGetInt,
  urlGetParams,
  urlGetString,
  type UrlGetOptions,
} from './params'

describe('url params perf', () => {
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100
  const OPTIONS_TEXT: UrlGetOptions = {
    urlOrParams:
      'https://example.test/path/?some-name=x&flag=yes&count=12&rate=0.5&lang=en&theme=dark',
  }

  it('a text of a URL, parsed params, looseNames, an integer, a boolean', () => {
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const getString = urlGetString
    const getInt = urlGetInt
    const getBoolean = urlGetBoolean
    const urlOrParams = urlGetParams(OPTIONS_TEXT.urlOrParams)
    const optionsParams: UrlGetOptions = { urlOrParams }
    const optionsLoose: UrlGetOptions = { urlOrParams, looseNames: true }
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (getString('flag', OPTIONS_TEXT) === 'yes') {
              count++
            }
          }
          return count
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (getString('flag', optionsParams) === 'yes') {
              count++
            }
          }
          return count
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (getString('someName', optionsLoose) === 'x') {
              count++
            }
          }
          return count
        },
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            sum += getInt('count', optionsParams) ?? 0
          }
          return sum
        },
        () => {
          let count = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            if (getBoolean('flag', optionsParams)) {
              count++
            }
          }
          return count
        },
      ],
    })
    console.log(
      '[test][urlGet] measured every case' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [293040 +/- 8239, 13053 +/- 691, 145940 +/- 6507, 14178 +/- 545, 16724 +/- 694]
    // gc.allocatedBytes.absoluteDiff: [107200 +/- 0, 18400 +/- 0, 92000 +/- 0, 18400 +/- 0, 20800 +/- 0]
  })
})
