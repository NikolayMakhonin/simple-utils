import { type IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import * as fs from 'fs'
import * as path from 'path'
import { poolFs } from './poolFs'

/**
 * Like fs.promises.readdir with the options recursive and withFileTypes, but it gives each entry as a pair of its path
 * and its Dirent. The path is relative to dir and has forward slashes. The order of the pairs is not fixed.
 * Each read of a folder holds a slot of the pool, which is poolFs by default.
 * If a subfolder disappears before its read, only its own entry is in the result. If dir is missing, the promise rejects
 */
export async function readDirRecursive(
  dir: string,
  pool?: null | IPool,
): Promise<[string, fs.Dirent][]> {
  const result: [string, fs.Dirent][] = []

  /** Adds the entries of the folder dirPath and of all folders inside it. The path subPath leads to it from dir */
  async function addEntries(dirPath: string, subPath: string): Promise<void> {
    let entries: fs.Dirent[]
    try {
      entries = await poolRunWait({
        pool: pool ?? poolFs,
        count: 1,
        func: () => fs.promises.readdir(dirPath, { withFileTypes: true }),
      })
    } catch (error) {
      // A subfolder can disappear after the read of the folder that holds it
      if (subPath && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        return
      }
      throw error
    }

    const promises: Promise<void>[] = []
    for (let i = 0, len = entries.length; i < len; i++) {
      const entry = entries[i]
      // A name of Linux can hold a backslash, which path.posix keeps
      const entrySubPath = path.posix.join(subPath, entry.name)
      result.push([entrySubPath, entry])
      if (entry.isDirectory()) {
        promises.push(addEntries(path.join(dirPath, entry.name), entrySubPath))
      }
    }
    await Promise.all(promises)
  }

  await addEntries(dir, '')
  return result
}
