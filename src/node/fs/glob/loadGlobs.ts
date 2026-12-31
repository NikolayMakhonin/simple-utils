import * as fs from 'fs'
import * as path from 'path'
import { globToRelative } from './globToRelative'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { poolFs } from 'src/node/fs/poolFs'

/** A glob, or a file like .gitignore with patterns */
export type GlobSource = {
  /** The glob, or the path of the file. An item with an empty value adds no glob */
  value: string
  /**
   * With 'pattern', value is a glob of createMatchPath. With 'file-contains-patterns', value is the path of a file. A
   * relative path counts from rootDir. The patterns of the file count from the folder of the file, as in git
   */
  valueType: 'file-contains-patterns' | 'pattern'
  /**
   * Puts the mark ^ of createMatchPath in front of the glob, or of each pattern of the file, so that it ignores the
   * paths that it matches. The patterns of a .gitignore file need this mark. Without it, they would include these paths
   */
  exclude: boolean
}

export type LoadGlobsOptions = {
  /**
   * The folder from which the globs of the result count. Pass the same folder to createMatchPath. By default, it is the
   * current folder
   */
  rootDir?: null | string
  globs?: null | GlobSource[]
}

/**
 * Reads the patterns of a file like .gitignore, one from each line. It leaves out empty lines, comments, and the spaces
 * around a pattern, except a space at the end that a backslash escapes
 */
export async function loadGlobsFromFile(filePath: string): Promise<string[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8')
  return content
    .split('\n')
    .map(trimPattern)
    .filter(o => o && !o.startsWith('#'))
}

/** Removes the spaces around the pattern, except the first one at the end if a backslash escapes it */
function trimPattern(line: string): string {
  const pattern = line.trim()
  const patternWithSpace = `${pattern} `
  return pattern.endsWith('\\') && line.includes(patternWithSpace)
    ? patternWithSpace
    : pattern
}

/**
 * Gives the globs of the list for createMatchPath. In place of each file, it gives the patterns of this file, converted
 * into globs, without those that name no file, such as `/`. The order of the list stays the same, because a later glob
 * overrides an earlier one
 */
export async function loadGlobs({
  rootDir,
  globs,
}: LoadGlobsOptions): Promise<string[]> {
  const globLists = await Promise.all(
    (globs ?? [])
      .filter(o => o.value)
      .map(async o => {
        const globList = await loadGlob(o, rootDir ?? '.')
        return o.exclude ? globList.map(glob => `^${glob}`) : globList
      }),
  )
  return globLists.flat()
}

async function loadGlob(
  { value, valueType }: GlobSource,
  rootDir: string,
): Promise<string[]> {
  switch (valueType) {
    case 'pattern':
      return [value]
    case 'file-contains-patterns': {
      const filePath = path.resolve(rootDir, value)
      const patterns = await poolRunWait({
        pool: poolFs,
        count: 1,
        func: () => loadGlobsFromFile(filePath),
      })
      const relativePath = path.relative(rootDir, path.dirname(filePath))
      return patterns.map(o => globToRelative(o, relativePath)).filter(o => o)
    }
    default:
      throw new Error(
        `[loadGlobs] valueType (${String(valueType)}) of glob (${value}) should be 'file-contains-patterns' or 'pattern'`,
      )
  }
}
