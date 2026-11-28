// TODO: write doc comments
export function globGitIgnoreToPicomatch(glob: string): string {
  const negative = glob.startsWith('!')
  if (negative) {
    glob = glob.substring(1)
  }
  // Convert glob from .gitignore to picomatch format
  // Because AI agents understands picomatch format better
  // A slash at the start or in the middle anchors a .gitignore pattern to the folder of its file.
  // A pattern without such a slash matches at any level below that folder
  const slashIndex = glob.indexOf('/')
  if (slashIndex === 0) {
    glob = glob.substring(1)
  } else if (
    (slashIndex < 0 || slashIndex === glob.length - 1) &&
    !glob.startsWith('**')
  ) {
    glob = `**/${glob}`
  }
  if (negative) {
    glob = '!' + glob
  }
  return glob
}
