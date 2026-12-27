import { describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { fsStats } from 'src/node/fs/fsStats'
import {
  getDrive,
  getFileId,
  pathResolve,
  walkPathHandleErrorDefault,
} from './helpers'

describe('getDrive', () => {
  it('returns the leading slash for the root and for a UNC path', () => {
    expect(getDrive('C:\\dir\\file')).toBe('C:')
    expect(getDrive('/')).toBe('/')
    expect(getDrive('\\\\server\\share\\file')).toBe('\\')
  })
})

describe('getFileId', () => {
  it('is the same for each hard link of a file, and different for another file', async () => {
    const dirTmp = `-tmp/-test/walkPathsHelpers/${process.pid}`
    await fs.promises.mkdir(dirTmp, { recursive: true })
    try {
      await fs.promises.writeFile(`${dirTmp}/a.txt`, '')
      await fs.promises.writeFile(`${dirTmp}/b.txt`, '')
      await fs.promises.link(`${dirTmp}/a.txt`, `${dirTmp}/link.txt`)
      const stats = await fsStats(`${dirTmp}/a.txt`)
      expect(getFileId(stats)).toBe(`${stats.dev}|${stats.ino}`)
      expect(getFileId(await fsStats(`${dirTmp}/link.txt`))).toBe(
        getFileId(stats),
      )
      expect(getFileId(await fsStats(`${dirTmp}/b.txt`))).not.toBe(
        getFileId(stats),
      )
    } finally {
      await fs.promises.rm(dirTmp, { recursive: true })
    }
  })
})

describe('pathResolve', () => {
  it('gives the root folder for a drive, and the same as path.resolve for other paths', () => {
    // In Windows, the drive of the current folder, for which path.resolve gives the current folder
    const drive = process.cwd().substring(0, 2)
    if (path.sep === '\\') {
      expect(pathResolve(drive)).toBe(`${drive}\\`)
    } else {
      // The name of a file in the current folder
      expect(pathResolve('C:')).toBe(path.resolve('C:'))
    }
    for (const itemPath of ['C:/', 'C:/dir', '', '.', 'dir/file', '../dir/']) {
      expect(pathResolve(itemPath)).toBe(path.resolve(itemPath))
    }
  })
})

describe('walkPathHandleErrorDefault', () => {
  it('handles only an error with the code ENOENT', () => {
    expect(walkPathHandleErrorDefault({ code: 'ENOENT' })).toBe(true)
    for (const error of [{ code: 'EACCES' }, new Error('ENOENT'), undefined]) {
      expect(walkPathHandleErrorDefault(error)).toBe(false)
    }
  })
})
