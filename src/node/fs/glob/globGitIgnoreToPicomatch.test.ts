import { describe, it, expect } from 'vitest'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

describe('globGitIgnoreToPicomatch', () => {
  function test(glob: string, expected: string) {
    expect(globGitIgnoreToPicomatch(glob)).toBe(expected)
  }

  it('anchors a pattern with a slash at the start or in the middle to the folder of its file', () => {
    test('doc/frotz', 'doc/frotz')
    test('/doc/frotz', 'doc/frotz')
    test('doc/frotz/', 'doc/frotz/')
    test('abc/**', 'abc/**')
    test('!doc/frotz', '!doc/frotz')
  })

  it('lets a pattern without such a slash match at any level', () => {
    test('frotz', '**/frotz')
    test('frotz/', '**/frotz/')
    test('*.log', '**/*.log')
    test('!*.log', '!**/*.log')
    test('**/foo', '**/foo')
    // Picomatch matches **.log at any level, but sub/**.log only directly in sub.
    // The path of the folder of the .gitignore file goes in front of the glob, which is relative to that folder.
    // Only the prefix lets **.log match at any level below that folder, as in git
    test('**.log', '**/**.log')
  })
})
