import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs'
import { walkPaths } from './walkPaths'

const DIR_TMP = '-tmp/-test/walkPaths'

beforeEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  await fs.promises.mkdir(DIR_TMP, { recursive: true })
})

afterEach(async () => {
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
        if (stat.isFile()) {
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
})
