import { describe, expect, it } from 'vitest'
import { getStackFrames } from './getStackFrames'

describe('getStackFrames', () => {
  it.each([
    [
      'V8',
      'Error\n    at a (b.js:1:1)\n    at c.js:2:2',
      '    at a (b.js:1:1)\n    at c.js:2:2',
    ],
    [
      'V8 with source-map-support',
      'Error: \n    at a (b.ts:1:1)',
      '    at a (b.ts:1:1)',
    ],
    [
      'V8 with a formatter that leaves the line of the error empty',
      '\n    at a (b.js:1:1)',
      '    at a (b.js:1:1)',
    ],
    [
      'Firefox and Safari',
      'a@b.js:1:1\n@c.js:2:2\n',
      'a@b.js:1:1\n@c.js:2:2\n',
    ],
    ['an error without a stack', undefined, ''],
    ['a stack that is no text', [], ''],
  ])('%s', (_, stack, expected) => {
    const error = new Error()
    error.stack = stack as string
    expect(getStackFrames(error)).toBe(expected)
  })
})
