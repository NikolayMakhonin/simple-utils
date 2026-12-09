/**
 * Converts a pattern of a .gitignore file into a glob of picomatch that matches the same paths relative to the folder
 * of that file, given the option dot of picomatch, since git matches names that start with a dot, and keeps the
 * leading ! that marks a negated pattern. The characters ( ) { } and |, which git reads literally and picomatch as
 * syntax, match literally in the glob too, but inside a class of the pattern, such as [(|)], they give a wrong glob
 */
export function globGitIgnoreToPicomatch(glob: string): string {
  const negative = glob.startsWith('!')
  let pattern = negative ? glob.substring(1) : glob
  // Picomatch is the target format, because AI agents understand it better than the format of .gitignore
  // A slash at the start or in the middle anchors a .gitignore pattern to the folder of its file.
  // A pattern without such a slash matches at any level below that folder
  const slashIndex = pattern.indexOf('/')
  if (slashIndex === 0) {
    pattern = pattern.substring(1)
  } else if (slashIndex < 0 || slashIndex === pattern.length - 1) {
    pattern = `**/${pattern}`
  }
  // Git reads a ! that the anchoring slash or the negation leaves at the start as a part of the name,
  // while picomatch reads a leading ! as a negation
  if (pattern.startsWith('!')) {
    pattern = `\\${pattern}`
  }
  // Git reads ( ) { } and | literally, while picomatch reads them as groups, extglobs such as +(a), lists of variants,
  // and alternatives. A class of one such character, such as [(], matches the character itself
  pattern = pattern.replace(PICOMATCH_ONLY_SYNTAX, match =>
    match.startsWith('\\') ? match : `[${match}]`,
  )
  return negative ? `!${pattern}` : pattern
}

// A backslash escape, which picomatch reads as git does, so the conversion keeps it,
// or one of the characters that git reads literally and picomatch as syntax
const PICOMATCH_ONLY_SYNTAX = /\\.|[(){}|]/gu
