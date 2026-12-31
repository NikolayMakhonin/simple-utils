import * as path from 'path'
import { pathNormalize } from 'src/node/fs/pathNormalize'
import { escapeGlob } from './escapeGlob'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

/**
 * Converts a line of a file like .gitignore into a glob for createMatchPath, where relativePath is the path of the
 * folder of that file from the root folder of the globs. The glob starts with this path. It matches the same files and
 * folders as git does by the line, but not what lies inside a folder that it matches.
 * For a line that names no file, such as `/`, `!`, or `a/..`, it gives an empty string, because git matches nothing by
 * it.
 * A character that a backslash escapes in the line matches literally, and so does a character of glob syntax in
 * relativePath, such as the parentheses of (group).
 * Three kinds of lines have another meaning than in git:
 * - A ^ at the start of the line stays at the start of the glob, where createMatchPath reads it as its mark
 * - The names . and .. before another name lead from the folder of the file, as in ./build, and several slashes in a
 *   row count as one, while git matches nothing by such a line
 * - A class such as [id] matches the characters i and d, as in git, but also the text [id] itself
 * Some lines give a wrong glob: a line with an escaped backslash, with a backslash at its end, or with a backslash
 * inside a class, such as [\]]. For a line with a [ or ] that has no pair, createMatchPath throws, while git accepts it
 */
export function globToRelative(glob: string, relativePath: string): string {
  const exclude = glob.startsWith('^')
  let pattern = globGitIgnoreToPicomatch(exclude ? glob.substring(1) : glob)
  if (!pattern) {
    return ''
  }
  const negative = pattern.startsWith('!')
  if (negative) {
    pattern = pattern.substring(1)
  }
  // A backslash of a .gitignore line escapes the next character
  pattern = pattern.replace(ESCAPED_CHARACTER, (_match, character: string) =>
    escapeGlob(character),
  )

  // The function globGitIgnoreToPicomatch gives a glob relative to the folder
  // of the .gitignore file, so the path of that folder goes in front of it
  if (relativePath) {
    pattern = `${escapeGlob(pathNormalize(relativePath))}/${pattern}`
  }
  pattern = pathNormalize(path.normalize(pattern))
  // At the start of a glob, createMatchPath reads these two characters as its marks
  if (pattern.startsWith('!') || pattern.startsWith('^')) {
    pattern = `./${pattern}`
  }

  if (negative) {
    pattern = `!${pattern}`
  }
  if (exclude) {
    pattern = `^${pattern}`
  }
  return pattern
}

// A backslash and the character after it, which the backslash escapes
const ESCAPED_CHARACTER = /\\(?<character>.)/gu
