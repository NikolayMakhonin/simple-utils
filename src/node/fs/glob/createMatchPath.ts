import picomatch from 'picomatch'
import * as path from 'path'
import { escapeRegExp } from 'src/common/string/escape/escapeRegExp'
import { pathNormalize } from 'src/node/fs/pathNormalize'
import { escapeGlob } from './escapeGlob'
import type { MatchPath } from './types'

export type CreateMatchPathOptions = {
  /**
   * Globs in the syntax of picomatch. Each of them can start with one of the marks !, ^, and ^!. If several globs match
   * a path, a later one overrides the earlier ones:
   * - `glob` includes the path
   * - `!glob` excludes it
   * - `^glob` ignores it, as a line of a .gitignore file does. An ignored path is excluded too
   * - `^!glob` ignores it no longer, as a line with ! does in a .gitignore file. This alone does not include the path.
   *   It is included or excluded again as the globs before it without ^ say
   *
   * A list that only excludes, such as `['!dist']`, includes everything else, and an empty list includes everything.
   * `*.log` matches only names directly in rootDir, not in its subfolders. `dist` matches only the file or folder
   * itself, and `dist/**` also everything inside the folder. A glob with a slash at the end, such as `dist/`, matches
   * only folders.
   * Parentheses belong to a name, as in `(app)/*.ts`, unless they hold a | or follow one of the characters ? * + @ !.
   * A glob also matches the path that has the same text. So `[id]/a.ts` matches the file a.ts in the folder `[id]`,
   * although `[id]` stands for one of the characters i and d. But `[id]/*.ts` does not match the files in this folder.
   * For them, put each special character into a class of its own, as in `[[]id[]]/*.ts`. The function escapeGlob does
   * this for a whole path. A backslash escapes nothing, because it counts as a slash, as in the paths of Windows
   */
  globs: string[]
  /**
   * The folder from which the globs count. The paths must be absolute then. Without rootDir, the paths must be
   * relative, and count from the same folder as the globs
   */
  rootDir?: null | string
  /** Makes no difference between capital and small letters */
  noCase?: null | boolean
}

/**
 * Creates a function that decides by globs whether to include a path. It gives true for an included path, false for an
 * excluded one, and null if the globs include some paths, but say nothing about this one.
 * A folder gets false instead of null if no glob can include anything inside it. So a caller can skip this folder.
 * A path counts as a folder if isDirectory is true, or if isDirectory is missing and the path ends with a slash
 */
export function createMatchPath({
  globs,
  rootDir,
  noCase,
}: CreateMatchPathOptions): MatchPath {
  const conditions = globs
    .map(o => createCondition(o, rootDir, noCase))
    .filter(o => o != null)
  const includeConditions = conditions.filter(o => !o.exclude && !o.negative)
  // Several globs can have the same folder above their matches, so the key is the pattern of the folder
  const parents = new Map<string, GlobPath>()
  includeConditions
    .flatMap(o => getParents(o.globPath))
    .forEach(o => parents.set(o.pattern, o))
  const parentRegExps = [...parents.values()].map(o => createRegExp(o, noCase))

  return function matchPath(itemPath, isDirectory) {
    const pathWithSlashes = pathNormalize(itemPath)
    // Without isDirectory, a slash at the end tells that the path is a folder
    const isDir = isDirectory ?? pathWithSlashes.endsWith('/')
    const pathMatched = removeOuterSlashes(pathWithSlashes)
    const result = matchConditions(conditions, pathMatched, isDir)
    if (result != null) {
      return result
    }
    // A list that only excludes, such as ['!dist'], includes everything else
    if (includeConditions.length === 0) {
      return true
    }
    return isDir && !canInclude(parentRegExps, pathMatched) ? false : null
  }
}

/** Applies the globs that match the path, one after another. It gives null if none of them includes or excludes the path */
function matchConditions(
  conditions: Condition[],
  itemPath: string,
  isDir: boolean,
): boolean | null {
  let include: boolean | null = null
  let exclude = false
  for (let i = 0, len = conditions.length; i < len; i++) {
    const condition = conditions[i]
    if ((isDir || !condition.onlyDir) && condition.regExp.test(itemPath)) {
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

/**
 * Tells whether a glob that includes paths can match something inside the folder. The regular expressions are those of
 * the folders above such matches
 */
function canInclude(parentRegExps: RegExp[], dirPath: string): boolean {
  return (
    // Two folders hold every path: the root folder /, whose path is empty here without its slash, and the folder from
    // which relative paths count, whose path is empty or a dot
    dirPath === '' ||
    dirPath === '.' ||
    parentRegExps.some(o => o.test(dirPath))
  )
}

/** Gives null for an empty glob */
function createCondition(
  globWithMarks: string,
  rootDir?: null | string,
  noCase?: null | boolean,
): Condition | null {
  let glob = pathNormalize(globWithMarks).trim()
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
      `[createMatchPath] Invalid glob (${globWithMarks}). A glob can start with one of the marks !, ^, and ^!. If a name starts with ! or ^, write ./ before it`,
    )
  }
  if (!glob) {
    return null
  }

  const globPath = resolveGlob(glob, rootDir)
  try {
    return {
      exclude,
      negative,
      onlyDir: glob.endsWith('/'),
      globPath,
      regExp: createRegExp(globPath, noCase),
    }
  } catch (error) {
    throw new Error(
      `[createMatchPath] Invalid glob (${globWithMarks}). Each bracket needs its pair, and a range such as [a-z] has to go forward. To match a bracket itself, put it into a class, such as [(] or [[]`,
      { cause: error },
    )
  }
}

/** A glob of the list without its marks */
type Condition = {
  /** The glob has the mark ^ */
  exclude: boolean
  /** The glob has the mark ! */
  negative: boolean
  /** The glob has a slash at the end, so it matches only folders */
  onlyDir: boolean
  globPath: GlobPath
  /** Matches paths without a slash at the start and at the end */
  regExp: RegExp
}

/**
 * A glob as an absolute path, or as a relative one if there is no rootDir. It has forward slashes, but none at the
 * start and none at the end
 */
type GlobPath = {
  /** The glob for picomatch */
  pattern: string
  /** The path that has the same text as the glob */
  text: string
}

function resolveGlob(glob: string, rootDir?: null | string): GlobPath {
  // A slash at the start leads to rootDir, while path.resolve would take it for the root folder of the drive
  const text = glob.startsWith('/') ? `.${glob}` : glob
  const pattern = text.replace(PLAIN_PARENTHESES, '[(]$<text>[)]')
  if (rootDir == null) {
    return { pattern: normalizeGlob(pattern), text: normalizeGlob(text) }
  }
  const dir = path.resolve(rootDir)
  return {
    pattern: normalizeGlob(path.resolve(escapeGlob(dir), pattern)),
    text: normalizeGlob(path.resolve(dir, text)),
  }
}

// A pair of parentheses that belongs to a name, such as (app). Picomatch would read it as a group, which matches app.
// These parentheses are something else: a list of variants with |, the part of an extglob after one of ? * + @ !, and a
// class that begins with a parenthesis, such as [(]
const PLAIN_PARENTHESES = /(?<![?*+@![])\((?<text>[^()|]*)\)/gu

function normalizeGlob(glob: string): string {
  return removeOuterSlashes(pathNormalize(path.normalize(glob)))
}

/**
 * Gives a regular expression for the paths that the glob matches. It also matches the path with the text of the glob,
 * so that a path with special characters in its names, such as `[...id]/page.ts`, finds its file as a glob
 */
function createRegExp(
  { pattern, text }: GlobPath,
  noCase?: null | boolean,
): RegExp {
  const regExp = picomatch.makeRe(pattern, {
    ...PICOMATCH_OPTIONS,
    nocase: !!noCase,
  })
  return regExp.test(text)
    ? regExp
    : new RegExp(`${regExp.source}|^${escapeRegExp(text)}$`, regExp.flags)
}

const PICOMATCH_OPTIONS = {
  // Reads every glob in the same way. Without this option, picomatch has a shorter way for some globs, by which c++
  // also matches the name c+
  fastpaths: false,
  // A wildcard also matches a name that starts with a dot
  dot: true,
  // The class [!a] matches every character except a, as in shells. Without this option, it matches a and !
  posix: true,
  // The mark ! is removed before, so a ! at the start belongs to a name
  nonegate: true,
  // A + matches itself, except in an extglob such as +(a). Without this option, picomatch leaves the + after a bracket
  // or a brace as a quantifier, so {+a,+b} gives an invalid regular expression
  regex: false,
  // Throws for a bracket without a pair. Without this option, x(y/*.ts gives a wrong regular expression
  strictBrackets: true,
  // Throws if the regular expression is invalid, as for [z-a]. Without this option, the glob matches nothing
  debug: true,
}

/**
 * Gives globs for the folders inside which the glob can match something. For `a/b/*.ts`, they are `a` and `a/b`. For
 * `a/**`, they are `a` and `a/**`, because this glob matches at every depth.
 * The last of them can be the glob itself. This changes nothing, because matchPath uses them only for a folder that no
 * including glob matches
 */
function getParents({ pattern, text }: GlobPath): GlobPath[] {
  const patternNames = pattern.split('/')
  const textNames = text.split('/')
  const parents: GlobPath[] = []
  for (let i = 0; i < patternNames.length; i++) {
    const name = patternNames[i]
    // The glob can match at every depth from here, if the name has two stars, or if one of its brackets closes only
    // after a slash, as in a{.ts,/index.ts}
    const isAnyDepth =
      name.includes('**') ||
      name.split(/[([{]/u).length > name.split(/[)\]}]/u).length
    const parentNames = [...patternNames.slice(0, i), isAnyDepth ? '**' : name]
    parents.push({
      pattern: parentNames.join('/'),
      text: textNames.slice(0, i + 1).join('/'),
    })
    if (isAnyDepth) {
      break
    }
  }
  return parents
}

/**
 * Removes a slash at the end, and a slash at the start, which every absolute path has except in Windows. With this
 * slash, picomatch would not match directly in the root folder: two stars between two slashes match at least one folder
 * there
 */
function removeOuterSlashes(filePath: string): string {
  const start = filePath.startsWith('/') ? 1 : 0
  const end = filePath.endsWith('/') ? filePath.length - 1 : filePath.length
  // In the path /, both slashes are the same one
  return filePath.substring(start, Math.max(start, end))
}
