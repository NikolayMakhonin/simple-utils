import * as fs from 'fs'
import * as path from 'path'
import { globToRelative } from './globToRelative'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { poolFs } from 'src/node/fs/poolFs'

// TODO: write doc comments
// see CreateMatchPathOptions['globs'] for glob syntax
export type Glob = {
  value: string
  /**
   * With 'pattern', value is a glob of createMatchPath.
   * With 'file-contains-patterns', value is the path of a file, relative to rootDir,
   * whose lines are globs of .gitignore, relative to the folder of that file
   */
  valueType: 'file-contains-patterns' | 'pattern'
  /**
   * exclude like .gitignore by adding ^ prefix to glob.
   * @see CreateMatchPathOptions
   */
  exclude: boolean
}
// TODO: write doc comments
export type LoadGlobsOptions = {
  /** default: cwd */
  rootDir?: null | string
  globs?: null | Glob[]
}

// TODO: write doc comments
function globExclude(glob: string): string {
  return '^' + glob
}

// TODO: write doc comments
export async function loadGlobsFromFile(filePath: string): Promise<string[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8')
  const lines = content.split('\n')
  const globs: string[] = []
  lines.forEach(line => {
    line = line.trim()
    if (!line || line.startsWith('#')) {
      return
    }
    globs.push(line)
  })
  return globs
}

// TODO: write doc comments
export async function loadGlobs(options: LoadGlobsOptions): Promise<string[]> {
  const rootDir = options.rootDir ?? '.'
  const result: string[] = []
  if (!options.globs?.length) {
    return result
  }
  const filesContainsGlobs: Glob[] = []
  options.globs.forEach(glob => {
    if (!glob.value) {
      return
    }
    if (glob.valueType === 'file-contains-patterns') {
      filesContainsGlobs.push(glob)
    } else if (glob.valueType === 'pattern') {
      result.push(glob.exclude ? globExclude(glob.value) : glob.value)
    } else {
      throw new Error(
        `[loadGlobs] valueType (${glob.valueType}) of glob (${glob.value}) should be 'file-contains-patterns' or 'pattern'`,
      )
    }
  })
  if (filesContainsGlobs.length) {
    // A later glob overrides an earlier one in createMatchPath.
    // So the globs of the files follow in the order of the files, whichever file is read first
    const filesGlobs: string[][] = []
    await Promise.all(
      filesContainsGlobs.map(async (glob, index) => {
        await poolRunWait({
          pool: poolFs,
          count: 1,
          func: async () => {
            const filePath = path.resolve(rootDir, glob.value)
            const globs = await loadGlobsFromFile(filePath)
            const relativePath = path.relative(rootDir, path.dirname(filePath))
            const fileGlobs: string[] = []
            globs.forEach(globValue => {
              globValue = globToRelative(globValue, relativePath)
              fileGlobs.push(glob.exclude ? globExclude(globValue) : globValue)
            })
            filesGlobs[index] = fileGlobs
          },
        })
      }),
    )
    for (let i = 0, len = filesGlobs.length; i < len; i++) {
      result.push(...filesGlobs[i])
    }
  }
  return result
}
