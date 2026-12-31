import { pathNormalize } from 'src/node/fs/pathNormalize'
import {
  createRegExp,
  getParents,
  type GlobPath,
  resolveGlob,
  toCanonicalPath,
} from './GlobPath'
import type { MatchPath } from './types'

export type CreateMatchPathOptions = {
  /**
   * Globs in the syntax of picomatch. Each of them can start with one of the marks !, ^, and ^!. If several globs match
   * a path, a later one overrides the earlier ones:
   * - `glob` includes the path
   * - `!glob` excludes it
   * - `^glob` ignores it, as a line of a .gitignore file does. An ignored path is excluded too
   * - `^!glob` ignores it no longer, as a line with ! does in a .gitignore file. This alone does not include the path.
   *   It is included or excluded again as the globs before it without ^ say. As in git, this changes nothing inside a
   *   folder that is ignored itself. So write `^dist/*` before `^!dist/a.txt`. The glob `^dist/**` ignores dist too
   *
   * An excluded folder is excluded with everything inside it, except what a later glob includes. So of the folder dist,
   * `['**', '!dist', 'dist/a.txt']` includes only this file. But `['!dist', '**']` includes all of it again, so put a
   * glob that includes many paths before those that exclude some of them.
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
 * A folder that is not included gets null if a glob can include something inside it, and false if none can. Inside an
 * excluded folder, only a glob that stands after the excluding one can. So a caller can skip a folder with false.
 * The function does not tell that a path lies inside a folder with false. A caller that has only a list of paths, and
 * walks through no folders, has to ask for each folder above a path too.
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
  const lastIncluding = conditions.findLastIndex(o => o.mark === '')
  const firstExcluding = conditions.findIndex(
    o => o.mark === '!' || o.mark === '^',
  )
  // Only a glob without a mark that stands after an excluding one can open an excluded folder
  const canOpenFolders = firstExcluding >= 0 && firstExcluding < lastIncluding
  const foldersAbove = createFoldersAbove(conditions, noCase)

  /**
   * Gives the index of the glob that decides about the path, or -1 if none does. This is the last glob that matches the
   * path. But an excluded folder is open if a later glob includes something inside it. Then the glob that excludes the
   * folder also decides about each path inside it, until a later glob includes the path or a folder between them
   */
  function findDeciding(itemPath: string, isDir: boolean): number {
    const index = findLastMatching(conditions, itemPath, isDir)
    if (!canOpenFolders || index >= lastIncluding) {
      return index
    }
    const dirPath = getFolderAbove(itemPath)
    // A closed folder says nothing about the paths inside it, because a walk comes to them only if it begins there
    if (dirPath == null || !canInclude(foldersAbove, dirPath, firstExcluding)) {
      return index
    }
    const dirIndex = findDeciding(dirPath, true)
    return dirIndex > index &&
      conditions[dirIndex].mark !== '' &&
      canInclude(foldersAbove, dirPath, dirIndex)
      ? dirIndex
      : index
  }

  return function matchPath(itemPath, isDirectory) {
    // Without isDirectory, a slash at the end tells that the path is a folder
    const isDir = isDirectory ?? SLASH_AT_END.test(itemPath)
    const pathMatched = toCanonicalPath(itemPath)
    const index = findDeciding(pathMatched, isDir)
    // A list that only excludes, such as ['!dist'], includes everything else
    if (index < 0 ? lastIncluding < 0 : conditions[index].mark === '') {
      return true
    }
    const isUndecided = isDir
      ? canInclude(foldersAbove, pathMatched, index)
      : index < 0
    return isUndecided ? null : false
  }
}

const SLASH_AT_END = /[\\/]$/u

/**
 * Gives the index of the last glob that matches the path and includes, excludes, or ignores it, or -1. A glob with ^!
 * does none of these. It only takes back the globs with ^ before it
 */
function findLastMatching(
  conditions: Condition[],
  itemPath: string,
  isDir: boolean,
): number {
  let isIgnoringTakenBack = false
  for (let i = conditions.length - 1; i >= 0; i--) {
    const { mark, onlyDir, regExp } = conditions[i]
    if (
      (!isIgnoringTakenBack || mark !== '^') &&
      (isDir || !onlyDir) &&
      regExp.test(itemPath)
    ) {
      if (mark !== '^!') {
        return i
      }
      isIgnoringTakenBack = true
    }
  }
  return -1
}

/**
 * Gives the path of the folder above the item, which is empty if the path has no slash. It gives null for the empty
 * path, and for a relative path that ends with `..`. Without its last name, such a path leads to a folder inside the
 * item, as `..` lies inside `../..`
 */
function getFolderAbove(itemPath: string): string | null {
  return !itemPath || itemPath === '..' || itemPath.endsWith('/..')
    ? null
    : itemPath.substring(0, itemPath.lastIndexOf('/'))
}

/** Tells whether a glob that stands after the index can include something inside the folder */
function canInclude(
  foldersAbove: FolderAbove[],
  dirPath: string,
  index: number,
): boolean {
  for (let i = 0, len = foldersAbove.length; i < len; i++) {
    const folder = foldersAbove[i]
    // The empty path is the root folder /, or the folder from which relative paths count, so it holds every path
    if (folder.index > index && (!dirPath || folder.regExp.test(dirPath))) {
      return true
    }
  }
  return false
}

/** Gives the folders above the paths that the globs without a mark match */
function createFoldersAbove(
  conditions: Condition[],
  noCase?: null | boolean,
): FolderAbove[] {
  // The last parent can be the glob itself. This changes no result, because matchPath asks only for the globs after the
  // one that decides about a folder, and none of them matches this folder
  const folders = conditions.flatMap(({ mark, globPath }, index) =>
    mark === '' ? getParents(globPath).map(o => ({ ...o, index })) : [],
  )
  // Several globs can have the same folder. The map keeps it once, with the index of the last of these globs, because
  // canInclude asks for a glob after an index. The key also has the text, because the regular expression matches it too
  const foldersUnique = new Map(
    folders.map(o => [`${o.pattern}\n${o.text}`, o]),
  )
  return [...foldersUnique.values()].map(o => ({
    regExp: createRegExp(o, noCase),
    index: o.index,
  }))
}

/** The folders above the paths that a glob without a mark matches */
type FolderAbove = {
  regExp: RegExp
  /** The index of the last glob in the list whose matches lie in these folders */
  index: number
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
      mark: `${exclude ? '^' : ''}${negative ? '!' : ''}` as const,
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

/** A glob of the list */
type Condition = {
  /** The marks at the start of the glob */
  mark: '' | '!' | '^' | '^!'
  /** The glob has a slash at the end, so it matches only folders */
  onlyDir: boolean
  globPath: GlobPath
  /** Matches paths in the form that toCanonicalPath gives */
  regExp: RegExp
}
