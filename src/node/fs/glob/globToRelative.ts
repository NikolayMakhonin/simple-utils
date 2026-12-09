import * as path from 'path'
import { pathNormalize } from 'src/node/fs/pathNormalize'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

/**
 * Like globGitIgnoreToPicomatch, but gives a glob of createMatchPath for a line
 * of a .gitignore-like file in the folder at relativePath from the root of the
 * globs: puts the path of that folder in front of the converted line, so that
 * the glob matches the paths that git matches by the line, also for a backslash
 * escape of the line and for characters of glob syntax in the folder, such as
 * the parentheses of (group). A leading ^, which marks an excluded glob of
 * createMatchPath, stays in front. Since createMatchPath reads a leading ! or ^
 * as its marks and a backslash as a slash, the glob comes out wrong for a
 * relativePath that starts with ! or ^, for an anchored line whose path starts
 * with them at an empty relativePath, such as /!name, for an escaped
 * backslash, for a backslash at the end of the line, and for a backslash
 * inside a class such as [\]]
 */
export function globToRelative(glob: string, relativePath: string): string {
  const exclude = glob.startsWith('^')
  let pattern = globGitIgnoreToPicomatch(exclude ? glob.substring(1) : glob)
  const negative = pattern.startsWith('!')
  if (negative) {
    pattern = pattern.substring(1)
  }
  // A backslash of a .gitignore line escapes the next character
  pattern = pattern.replace(ESCAPED_CHARACTER, (_match, character: string) =>
    character.replace(GLOB_SYNTAX, '[$&]'),
  )

  // The function globGitIgnoreToPicomatch gives a glob relative to the folder
  // of the .gitignore file, so the path of that folder goes in front of it
  if (relativePath) {
    pattern = `${pathNormalize(relativePath).replace(GLOB_SYNTAX, '[$&]')}/${pattern}`
  }
  pattern = pathNormalize(path.normalize(pattern))

  if (negative) {
    pattern = `!${pattern}`
  }
  if (exclude) {
    pattern = `^${pattern}`
  }
  return pattern
}

// The characters that have a meaning in a glob of picomatch, apart from a !,
// +, or @, which has one inside the glob only before a ( that this set turns
// into a class. A class of one such character, such as [(], matches the
// character itself and holds no backslash, which createMatchPath would turn
// into a slash
const GLOB_SYNTAX = /[*?[\](){}|]/gu
// A backslash and the character after it, which the backslash escapes
const ESCAPED_CHARACTER = /\\(?<character>.)/gu
