import { describe, expect, it } from 'vitest'
import { pathNormalize } from './pathNormalize'

describe('pathNormalize', () => {
  function test(filePath: string, expected: string) {
    expect(pathNormalize(filePath)).toBe(expected)
  }

  it('base', () => {
    test('', '')
    test('a', 'a')
    test('/', '/')
    test('\\', '/')
    test('//', '/')
    test('\\\\', '/')
    test('/\\', '/')
    test('\\/', '/')
    test('a/b', 'a/b')
    test('a\\b', 'a/b')
    test('a/\\//b', 'a/b')
    test('/a/', '/a/')
    test('\\a\\', '/a/')
    test('C:\\dir\\file.txt', 'C:/dir/file.txt')
    test('\\\\server\\share', '/server/share')
    test('a\\.\\..\\b', 'a/./../b')
  })
})
