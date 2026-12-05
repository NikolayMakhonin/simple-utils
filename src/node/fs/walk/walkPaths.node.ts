import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { walkPaths } from './walkPaths'

const DIR_TMP = '-tmp/-test/walkPaths'

beforeEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  await fs.promises.mkdir(DIR_TMP, { recursive: true })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
})

describe('walkPaths', () => {
  it('follows a chain of relative links from the folder of each link', async () => {
    await fs.promises.mkdir(DIR_TMP + '/a')
    await fs.promises.mkdir(DIR_TMP + '/b')
    await fs.promises.writeFile(DIR_TMP + '/b/target.txt', 'xyz')
    await fs.promises.symlink('target.txt', DIR_TMP + '/b/l2', 'file')
    await fs.promises.symlink('../b/l2', DIR_TMP + '/a/l1', 'file')

    const fileSizes: number[] = []
    await walkPaths({
      paths: [DIR_TMP + '/a'],
      walkLinks: true,
      handlePath: ({ stat }) => {
        if (stat.isFile) {
          fileSizes.push(stat.size)
        }
        return true
      },
    })
    expect(fileSizes).toEqual([3])
  })

  it('a handleLog that rejects rejects the walk', async () => {
    await fs.promises.writeFile(DIR_TMP + '/file.txt', 'x')
    const error = new Error('log error')
    await expect(
      walkPaths({
        paths: [DIR_TMP],
        log: { handleLog: () => Promise.reject(error) },
      }),
    ).rejects.toBe(error)
  })

  it('a folder whose read fails with a handled error adds no size of its own', async () => {
    await fs.promises.mkdir(DIR_TMP + '/dir')
    const dirPath = path.resolve(DIR_TMP + '/dir')
    // A folder entry has the size 4096 on most file systems of Linux and 0 on NTFS
    const lstat = fs.promises.lstat
    vi.spyOn(fs.promises, 'lstat').mockImplementation(async filePath => {
      const stat = await lstat(filePath, { bigint: true })
      if (filePath === dirPath) {
        stat.size = BigInt(4096)
      }
      return stat
    })
    vi.spyOn(fs.promises, 'readdir').mockRejectedValue(
      Object.assign(new Error('[test] access denied'), { code: 'EACCES' }),
    )
    const result = await walkPaths({
      paths: [dirPath],
      handleError: err => err.code === 'EACCES',
    })
    expect(result.countDirs).toBe(1)
    expect(result.totalSize).toBe(0)
  })

  it('rejects for a given path that does not exist, unless handleError handles it', async () => {
    const missingPath = DIR_TMP + '/missing'
    await expect(walkPaths({ paths: [missingPath] })).rejects.toMatchObject({
      code: 'ENOENT',
    })
    const result = await walkPaths({
      paths: [missingPath],
      handleError: err => err.code === 'ENOENT',
    })
    expect(result.countFiles + result.countDirs + result.countLinks).toBe(0)
  })
})
