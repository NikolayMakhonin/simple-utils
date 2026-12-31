import { AbortError } from '@flemist/abort-controller-fast'
import { describe, expect, it } from 'vitest'
import { isAbortError } from './isAbortError'

describe('isAbortError', () => {
  it.each([
    [new AbortError('msg'), true],
    [new DOMException('msg', 'AbortError'), true],
    [new DOMException('msg', 'TimeoutError'), false],
    [new Error('AbortError'), false],
    [{ name: 'AbortError' }, false],
    ['AbortError', false],
    [null, false],
    [undefined, false],
  ])('%s gives %s', (error, expected) => {
    expect(isAbortError(error)).toBe(expected)
  })
})
