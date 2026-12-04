import { type IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import * as fs from 'fs'
import { type Dirent } from 'fs'
import * as path from 'path'
import { poolFs } from './pools'
import { pathNormalize } from './pathNormalize'

function readDir(dir: string, pool?: null | IPool): Promise<Dirent[]> {
  return poolRunWait({
    pool: pool ?? poolFs,
    count: 1,
    func: () => {
      return fs.promises.readdir(dir, { withFileTypes: true })
    },
  })
}

/**
 * Like fs.promises.readdir with recursive and withFileTypes,
 * but gives each entry with its path relative to dir, with forward slashes,
 * and reads the folders through the pool, poolFs by default.
 * The entries come in no fixed order.
 * A subfolder that disappears during the read is left out, while a missing dir rejects
 */
export async function readDirRecursive(
  dir: string,
  pool?: null | IPool,
): Promise<[string, Dirent][]> {
  const result: [string, Dirent][] = []
  async function readDirRecursiveInner(
    dir: string,
    subPath: string,
  ): Promise<void> {
    let entries: Dirent[]
    try {
      entries = await readDir(dir, pool)
    } catch (err) {
      // tolerate concurrent removal of nested subdirectories;
      // top-level ENOENT is handled by the caller
      if (subPath !== '' && err.code === 'ENOENT') {
        return
      }
      throw err
    }
    let promises: Promise<void>[] | null = null
    entries.forEach(entry => {
      const entrySubpath = path.join(subPath, entry.name)
      result.push([pathNormalize(entrySubpath), entry])
      if (entry.isDirectory()) {
        if (promises == null) {
          promises = []
        }
        promises.push(
          readDirRecursiveInner(path.join(dir, entry.name), entrySubpath),
        )
      }
    })
    if (promises != null) {
      await Promise.all(promises)
    }
  }
  await readDirRecursiveInner(dir, '')
  return result
}
