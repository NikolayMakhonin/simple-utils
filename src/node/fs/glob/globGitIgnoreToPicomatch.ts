/**
 * Converts a pattern of a .gitignore file into a glob of picomatch that matches the same paths relative to the folder
 * of that file, and keeps the leading ! that marks a negated pattern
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
  return negative ? `!${pattern}` : pattern
}
