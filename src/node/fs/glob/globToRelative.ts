import * as path from 'path'
import { pathNormalize } from 'src/node/fs/pathNormalize'
import { globGitIgnoreToPicomatch } from './globGitIgnoreToPicomatch'

// /glob => <relativePath>/glob
// dir/glob => <relativePath>/dir/glob
// ./dir/glob => <relativePath>/dir/glob
// ../glob => <relativePath>/../glob
// **/glob => <relativePath>/**/glob
// *.glob => <relativePath>/**/*.glob
// glob => <relativePath>/**/glob
/**
 *  @param glob - .gitignore glob pattern
 *  @param relativePath - relative path from the directory where the glob should be applied
 *  @return - glob pattern relative to the given path
 */
export function globToRelative(glob: string, relativePath: string): string {
  const exclude = glob.startsWith('^')
  if (exclude) {
    glob = glob.substring(1)
  }
  glob = globGitIgnoreToPicomatch(glob)
  const negative = glob.startsWith('!')
  if (negative) {
    glob = glob.substring(1)
  }

  // globGitIgnoreToPicomatch gives a glob relative to the folder of the .gitignore.
  // The path of that folder goes in front of it
  if (relativePath) {
    glob = relativePath + '/' + glob
  }
  glob = pathNormalize(path.normalize(glob))

  if (negative) {
    glob = '!' + glob
  }
  if (exclude) {
    glob = '^' + glob
  }
  return glob
}
