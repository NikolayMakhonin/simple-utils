/**
 * Converts a pattern of a .gitignore file into a glob of picomatch, which matches the same files and folders as git
 * does by the pattern. But the glob does not match what lies inside a folder that it matches, while git ignores that
 * too. The paths have to be relative to the folder of the .gitignore file.
 * Call picomatch with the options { dot: true, posix: true, regex: false, fastpaths: false }, because git also matches
 * names that start with a dot, reads [!a] as any character except a, and reads a + as an ordinary character, also in
 * c++. A ! at the start, which negates the pattern, stays at the start of the glob. A / at the end, by which git
 * matches folders alone, stays at the end of the glob. Picomatch then matches a path only if the path ends with a /
 * too.
 * For a pattern that names no file, such as `/`, `!`, or `a/..`, it gives an empty string, because git matches nothing
 * by it.
 * One thing is different from git: a class such as [id] matches the characters i and d, but also the text [id] itself
 */
export function globGitIgnoreToPicomatch(glob: string): string {
  const negative = glob.startsWith('!')
  let pattern = negative ? glob.substring(1) : glob
  if (NO_FILE_NAME.test(pattern)) {
    return ''
  }
  // By abc/**, git matches only what lies inside the folder abc, while picomatch matches this folder too. Picomatch
  // matches by abc/**/* as git does by abc/**
  pattern = pattern.replace(GLOBSTAR_AT_END, '**/*')
  // The library works with globs of picomatch, because AI agents understand them better than the patterns of
  // .gitignore. In a .gitignore file, a pattern with a slash at the start or in the middle matches only a path that
  // begins in the folder of the file. A pattern without such a slash matches at any level below that folder
  const slashIndex = pattern.indexOf('/')
  if (slashIndex === 0) {
    pattern = pattern.substring(1)
  } else if (slashIndex < 0 || slashIndex === pattern.length - 1) {
    pattern = `**/${pattern}`
  }
  // After the removal of a leading ! or slash, the rest of the pattern can start with another !. Git reads it as a part
  // of the name, while picomatch would read it as a negation
  if (pattern.startsWith('!')) {
    pattern = `\\${pattern}`
  }
  // Git reads ( ) { } | and " literally. Picomatch reads them as groups, extglobs such as +(a), lists of variants, and
  // alternatives, and it drops a ". A class of one such character, such as [(], matches the character itself
  pattern = pattern.replace(PICOMATCH_ONLY_SYNTAX, match =>
    match.length > 1 ? match : `[${match}]`,
  )
  return negative ? `!${pattern}` : pattern
}

// A pattern that names no file. It holds only slashes, or its last name is `.` or `..`, with or without a slash behind
// it. A backslash can escape such a dot, and a backslash that escapes nothing counts as a slash here
const NO_FILE_NAME = /^[\\/]*$|(?:^|\/)(?:\\?\.){1,2}[\\/]*$/u
// A ** that is the whole last name of a pattern, as in abc/** and abc/**/
const GLOBSTAR_AT_END = /(?<=^|\/)\*\*(?=\/?$)/u
// One of the characters that git reads literally and picomatch as syntax. The first two parts find a backslash escape
// and a class, which can hold these characters. Picomatch reads both as git does, so the conversion keeps them
const PICOMATCH_ONLY_SYNTAX = /\\.|\[[!^]?\]?[^\][]*\]|[(){}|"]/gu
