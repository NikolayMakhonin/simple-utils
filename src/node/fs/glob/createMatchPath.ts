import picomatch from 'picomatch'
import * as path from 'path'
import { pathNormalize } from 'src/node/fs/pathNormalize'

/**
 * true - include the path
 * false - exclude the path
 * null - no match, do default action
 *
 * isDirectory tells that the path is a folder, which a glob with a trailing slash
 * requires, as in .gitignore; without isDirectory such a glob matches nothing
 */
export type MatchPath = (
  path: string,
  isDirectory?: null | boolean,
) => boolean | null
// TODO: write doc comments
export type CreateMatchPathOptions = {
  /**
   * Behavior:
   * let include = null
   * let exclude = false
   *
   * for each glob:
   * if glob matched
   * if pattern is `glob` then include = true; exclude = false
   * if pattern is `!glob` then include = false; exclude = false
   * if pattern is `^glob` then exclude = true
   * if pattern is `^!glob` then exclude = false
   * if pattern is `!^glob` then incorrect should throw error
   *
   * result = exclude ? false : include
   * so the result is null when no glob matched
   *
   * A backslash counts as a path separator, as in a path of Windows,
   * so it cannot escape a special character of a glob
   */
  globs: string[]
  rootDir?: null | string
  noCase?: null | boolean
}

/**
 * Matches paths by globs, where a later glob that matches a path overrides
 * an earlier one, as in .gitignore. Each glob is a glob of picomatch,
 * relative to rootDir when it is given. So `*.log` matches only at the top,
 * while the same line of a .gitignore file matches at any depth.
 * A glob with a trailing slash matches exclusively a folder, as in .gitignore,
 * which the caller of matchPath marks by isDirectory
 */
export function createMatchPath({
  globs,
  rootDir,
  noCase,
}: CreateMatchPathOptions): MatchPath {
  type Condition = {
    /** exclude element and all its children */
    // exclude `node_modules` + include `node_modules/some-lib` = exclude `node_modules/some-lib`
    // это сделано для избежания лишнего обхода по дереву, чтобы исключать целые папки
    // это может быть целесообразно только для операций с файловой системой,
    // т.к. обход по дереву может быть дорогим
    // это скорее запрет дальнейшего обхода + !include
    exclude: boolean
    negative: boolean
    debugInfo: string
    match: (path: string) => boolean
  }

  const conditions: Condition[] = []
  globs.forEach(glob => {
    glob = pathNormalize(glob).trim()
    const exclude = glob.startsWith('^')
    if (exclude) {
      glob = glob.substring(1).trim()
    }
    const negative = glob.startsWith('!')
    if (negative) {
      glob = glob.substring(1).trim()
    }
    if (glob.startsWith('!') || glob.startsWith('^')) {
      throw new Error(
        `[createMatchPath] Invalid glob pattern: "${glob}". The syntax '${glob.substring(0, 2)}' is not supported. Valid glob patterns use: * (match any characters), ** (match any directories), ? (match single character), [abc] (character class), ! (negate pattern), ^ (exclude if included). Examples of valid patterns: "*.js", "src/**/*.ts", "!node_modules", "^dist". Avoid starting with '!' after '^' or multiple special prefixes.`,
      )
    }
    // An empty glob is skipped before path.resolve, which would turn it into rootDir itself
    if (!glob) {
      return
    }
    if (glob.startsWith('/')) {
      glob = '.' + glob
    }

    const globAbsolute = rootDir
      ? globResolve(rootDir, glob)
      : pathNormalize(glob)

    let matcher: (path: string) => boolean
    try {
      matcher = picomatch(globAbsolute, {
        nocase: noCase ?? false,
        dot: true,
        strictBrackets: true, // Validate bracket balance for patterns like "["
      })
    } catch (error) {
      throw new Error(
        `[createMatchPath] Invalid glob pattern: "${glob}". ${error instanceof Error ? error.message : 'Unknown error'}. Valid glob patterns use: * (match any characters), ** (match any directories), ? (match single character), [abc] (character class with balanced brackets), ! (negate pattern), ^ (exclude if included). Examples: "*.js", "src/**/*.ts", "!node_modules", "[abc]def.txt". Ensure all brackets [ ] are properly closed and balanced.`,
        { cause: error },
      )
    }

    conditions.push({
      exclude,
      negative,
      debugInfo: globAbsolute,
      match: matcher,
    })
  })

  return function matchPath(_path: string, isDirectory?: null | boolean) {
    _path = pathNormalize(_path)
    // picomatch matches a glob with a trailing slash exclusively to a path that ends
    // with a slash, and a glob without it to no such path, so a folder tests both forms
    let pathFolder: string | null = null
    if (isDirectory) {
      pathFolder = _path.endsWith('/') ? _path : _path + '/'
    }
    let include: boolean | null = null
    let exclude = false
    for (let i = 0, len = conditions.length; i < len; i++) {
      const condition = conditions[i]
      const conditionResult =
        condition.match(_path) ||
        (pathFolder != null && condition.match(pathFolder))
      if (conditionResult) {
        if (condition.exclude) {
          exclude = !condition.negative
        } else {
          include = !condition.negative
          exclude = false
        }
      }
    }
    return exclude ? false : include
  }
}

/**
 * Resolves the glob against rootDir as path.resolve does, and escapes the characters
 * of glob syntax in the part of the result that comes from rootDir or a folder above it,
 * so that a folder such as `Program Files (x86)` matches itself
 */
function globResolve(rootDir: string, glob: string): string {
  let globResolved = pathNormalize(path.resolve(rootDir, glob))
  // path.resolve drops the trailing slash that marks a glob for folders
  if (glob.endsWith('/') && !globResolved.endsWith('/')) {
    globResolved += '/'
  }
  // The deepest folder of rootDir or above it that holds the resolved glob,
  // because a glob with `..` moves up from rootDir
  let base = pathNormalize(path.resolve(rootDir))
  while (
    globResolved !== base &&
    !globResolved.startsWith(base.endsWith('/') ? base : base + '/')
  ) {
    const parent = pathNormalize(path.dirname(base))
    if (parent === base) {
      // The glob names another drive, so no part of it comes from rootDir
      return globResolved
    }
    base = parent
  }
  return escapeGlob(base) + globResolved.substring(base.length)
}

/** Puts a backslash before each character of glob syntax, which picomatch then reads literally */
function escapeGlob(text: string): string {
  return text.replace(/[*?[\](){}!+@\\]/g, '\\$&')
}
