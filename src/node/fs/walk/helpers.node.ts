import { describe, it, expect } from 'vitest'
import { getDrive } from './helpers'

describe('getDrive', () => {
  it('returns the leading slash for the root and for a UNC path', () => {
    expect(getDrive('C:\\dir\\file')).toBe('C:')
    expect(getDrive('/')).toBe('/')
    expect(getDrive('\\\\server\\share\\file')).toBe('\\')
  })
})
