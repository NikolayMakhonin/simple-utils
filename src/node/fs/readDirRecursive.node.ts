import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { type IPool, Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { delay } from 'src/common/async/wait/delay'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { poolFs } from './poolFs'
import { readDirRecursive } from './readDirRecursive'

const DIR_TMP = `-tmp/-test/readDirRecursive/${process.pid}`

beforeEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  await fs.promises.mkdir(DIR_TMP, { recursive: true })
})

afterEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
})

describe('readDirRecursive', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./readDirRecursive.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(503)
  })

  /** Reads DIR_TMP and gives the path of each entry with its kind, sorted */
  async function read(pool?: null | IPool) {
    const entries = await readDirRecursive(DIR_TMP, pool)
    return entries
      .map(([subPath, entry]) => {
        const kind = entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : '-'
        return `${subPath} ${kind}`
      })
      .sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
  }

  it('gives the entries of all folders with their paths relative to dir', async () => {
    await expect(read()).resolves.toEqual([])
    await fs.promises.mkdir(`${DIR_TMP}/a/b/empty`, { recursive: true })
    await fs.promises.writeFile(`${DIR_TMP}/file.txt`, '')
    await fs.promises.writeFile(`${DIR_TMP}/a/file.txt`, '')
    await fs.promises.writeFile(`${DIR_TMP}/a/b/file.txt`, '')
    await expect(read()).resolves.toEqual([
      'a dir',
      'a/b dir',
      'a/b/empty dir',
      'a/b/file.txt file',
      'a/file.txt file',
      'file.txt file',
    ])
  })

  it('does not follow a link to a folder', async () => {
    await fs.promises.mkdir(`${DIR_TMP}/a`)
    await fs.promises.writeFile(`${DIR_TMP}/a/file.txt`, '')
    // Windows lets everybody create a link of this type, and other systems ignore the type
    await fs.promises.symlink(
      path.resolve(DIR_TMP, 'a'),
      `${DIR_TMP}/link`,
      'junction',
    )
    await expect(read()).resolves.toEqual([
      'a dir',
      'a/file.txt file',
      'link -',
    ])
  })

  /** Reads DIR_TMP, and calls change after the function has found the entries of DIR_TMP and before it reads a subfolder */
  async function readWithChange(change: () => Promise<void>) {
    // The operations with this pool run one after another, in the order in which they ask for its slot
    const pool = new Pool(1)
    const result = read(pool)
    await poolRunWait({ pool, count: 1, func: change })
    return result
  }

  it('gives no entries inside a folder that disappears before its read', async () => {
    await fs.promises.mkdir(`${DIR_TMP}/a`)
    await fs.promises.mkdir(`${DIR_TMP}/b`)
    await fs.promises.writeFile(`${DIR_TMP}/b/file.txt`, '')
    await expect(
      readWithChange(() => fs.promises.rmdir(`${DIR_TMP}/a`)),
    ).resolves.toEqual(['a dir', 'b dir', 'b/file.txt file'])
  })

  it('takes a slot of the pool for each read, by default of poolFs', async () => {
    for (const poolGiven of [null, new Pool(2)]) {
      const pool = poolGiven ?? poolFs
      pool.hold(pool.heldCountMax)
      let isRead = false
      const result = read(poolGiven).then(() => {
        isRead = true
      })
      await delay(50)
      expect(isRead).toBe(false)
      void pool.release(pool.heldCountMax)
      await result
    }
  })

  it('errors', async () => {
    // An empty path is no path to the current folder
    for (const dir of [`${DIR_TMP}/missing`, '']) {
      await expect(readDirRecursive(dir)).rejects.toThrow('ENOENT')
    }
    await fs.promises.mkdir(`${DIR_TMP}/a`)
    await expect(
      readWithChange(async () => {
        await fs.promises.rmdir(`${DIR_TMP}/a`)
        await fs.promises.writeFile(`${DIR_TMP}/a`, '')
      }),
    ).rejects.toThrow('ENOTDIR')
  })
})
