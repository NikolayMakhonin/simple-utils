import { describe, it, expect } from 'vitest'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

describe('globGitIgnoreToPicomatch', () => {
  it('anchors a pattern with a slash at the start or in the middle to the folder of its file', () => {
    expect(globGitIgnoreToPicomatch('doc/frotz')).toBe('doc/frotz')
    expect(globGitIgnoreToPicomatch('/doc/frotz')).toBe('doc/frotz')
    expect(globGitIgnoreToPicomatch('doc/frotz/')).toBe('doc/frotz/')
    expect(globGitIgnoreToPicomatch('abc/**')).toBe('abc/**')
    expect(globGitIgnoreToPicomatch('!doc/frotz')).toBe('!doc/frotz')
  })

  it('lets a pattern without such a slash match at any level', () => {
    expect(globGitIgnoreToPicomatch('frotz')).toBe('**/frotz')
    expect(globGitIgnoreToPicomatch('frotz/')).toBe('**/frotz/')
    expect(globGitIgnoreToPicomatch('*.log')).toBe('**/*.log')
    expect(globGitIgnoreToPicomatch('!*.log')).toBe('!**/*.log')
    expect(globGitIgnoreToPicomatch('**/foo')).toBe('**/foo')
  })
})
