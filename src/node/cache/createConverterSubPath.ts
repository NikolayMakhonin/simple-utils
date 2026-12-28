import type { Converter } from 'src/common/converter'
import { pathNormalize } from 'src/node/fs/pathNormalize'

export type CacheConverterSubPathOptions = {
  /** What stands before the key in each path, such as `words/` for a subfolder. Default: nothing */
  prefix?: null | string
  /** What stands after the key in each path, such as `.value`. Default: nothing */
  suffix?: null | string
  /**
   * How many of the first letters of a key become folders, so that no folder holds too many files. With 2, the key
   * `abcdef` gives the path `a/b/cdef`. The keys must contain no slash then. Default: 0
   */
  splitKeyLetters?: null | number
}

/**
 * Creates a converter between the keys of a storage and the paths of their files. Each path is relative to the folder of
 * the storage and has forward slashes. For a path that `to` gives for no key, `from` gives null
 */
export function createConverterSubPath(
  options: CacheConverterSubPathOptions,
): Converter<string, string, string, string | null> {
  // A path that is relative to a folder does not begin with a slash
  const prefix = pathNormalize(options.prefix ?? '').replace(/^\//u, '')
  const suffix = pathNormalize(options.suffix ?? '')
  const lettersCount = options.splitKeyLetters ?? 0

  function to(key: string): string {
    const keyPath = lettersCount > 0 ? splitLetters(key, lettersCount) : key
    return pathNormalize(prefix + keyPath + suffix)
  }

  function from(subPath: string): string | null {
    const keyPath = subPath.slice(prefix.length, subPath.length - suffix.length)
    const key = lettersCount > 0 ? keyPath.replaceAll('/', '') : keyPath
    // A path with another prefix or suffix, or with other folders, belongs to no key
    return to(key) === subPath ? key : null
  }

  return { to, from }
}

/** Makes each of the first letters a folder. The last letter always stays in the name of the file */
function splitLetters(key: string, count: number): string {
  // A letter can take two UTF-16 units. Array.from keeps them together, and a text cut between them is no valid name
  const letters = Array.from(key)
  const folders = letters.splice(0, Math.min(count, letters.length - 1))
  return [...folders, letters.join('')].join('/')
}
