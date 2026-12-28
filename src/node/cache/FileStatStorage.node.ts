import * as fs from 'fs'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { delay } from 'src/common/async/wait/delay'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { createConverterSubPath } from './createConverterSubPath'
import { FileStatStorage } from './FileStatStorage'
import { FileStorage } from './FileStorage'

const DIR_TMP = `-tmp/-test/FileStatStorage/${process.pid}`
const DIR_STORAGE = `${DIR_TMP}/storage`
const DATE = Date.UTC(2020, 0, 1)

function createFileStorage(suffix: string): FileStorage {
  return new FileStorage({
    dir: DIR_STORAGE,
    tmpDir: `${DIR_TMP}/tmp`,
    // The slash at the start must not lead the file of a value and its stat to different folders
    converterSubPath: createConverterSubPath({ prefix: '/p/', suffix }),
  })
}

function createStorages() {
  const value = createFileStorage('.value')
  const error = createFileStorage('.error')
  return {
    value,
    error,
    stat: new FileStatStorage({ storages: { value, error } }),
  }
}

describe('FileStatStorage', () => {
  beforeEach(async () => {
    await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  })

  it('keeps each stat in the dates of the file of its value or its error', async () => {
    const { value, error, stat } = createStorages()
    expect(await stat.getEntries()).toEqual(new Map())
    await value.set('a', new Uint8Array(3))
    await error.set('b', new Uint8Array(5))
    const statA = {
      dateModified: DATE + 1,
      dateUsed: DATE + 2,
      size: 3,
      hasError: false,
    }
    const statB = {
      dateModified: DATE + 3,
      dateUsed: DATE + 4,
      size: 5,
      hasError: true,
    }
    await stat.set('a', statA)
    await stat.set('b', statB)

    const statOther = createStorages().stat
    expect(await statOther.get('a')).toEqual(statA)
    expect(await statOther.get('b')).toEqual(statB)
    expect(new Set(await statOther.getKeys())).toEqual(new Set(['a', 'b']))
    expect(await statOther.getEntries()).toEqual(
      new Map([
        ['a', statA],
        ['b', statB],
      ]),
    )
  })

  it('gives the size of the file in place of the size of the stat', async () => {
    const { value, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    await stat.set('a', { dateModified: DATE, dateUsed: DATE, size: 100 })
    expect(await stat.get('a')).toMatchObject({ size: 3 })
  })

  it('gives whole milliseconds', async () => {
    const { value, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    // Linux gives such a date after utimes with DATE + 5
    const seconds = (DATE + 4.999) / 1000
    const filePath = path.join(DIR_STORAGE, 'p/a.value')
    await fs.promises.utimes(filePath, seconds, seconds)
    expect(await stat.get('a')).toMatchObject({
      dateModified: DATE + 5,
      dateUsed: DATE + 5,
    })
  })

  it('shows each change of the files at once', async () => {
    const { value, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    await stat.set('a', { dateModified: DATE, dateUsed: DATE, size: 3 })
    expect((await stat.getEntries()).size).toBe(1)
    // Only the file itself holds the stat
    stat.delete('a')
    expect(await stat.getKeys()).toEqual(['a'])

    await value.delete('a')
    await value.set('b', new Uint8Array(1))
    expect(await stat.get('a')).toBeUndefined()
    expect(await stat.getKeys()).toEqual(['b'])
    expect(Array.from((await stat.getEntries()).keys())).toEqual(['b'])
  })

  it('getEntries leaves out a file that disappears in the meantime', async () => {
    const { value, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    vi.spyOn(value, 'getKeys').mockResolvedValue(['a', 'disappeared'])
    expect(Array.from((await stat.getEntries()).keys())).toEqual(['a'])
  })

  it('works with the files only while it holds a slot of the pool', async () => {
    const { value } = createStorages()
    const pool = new Pool(1)
    const stat = new FileStatStorage({ storages: { value }, pool })
    await value.set('a', new Uint8Array(3))
    const statA = { dateModified: DATE, dateUsed: DATE, size: 3 }
    for (const operation of [
      () => stat.set('a', statA),
      () => stat.get('a'),
      () => stat.getEntries(),
    ]) {
      pool.hold(1)
      const onEnd = vi.fn()
      const promise = operation().then(onEnd)
      await delay(20)
      expect(onEnd).not.toHaveBeenCalled()
      pool.release(1)
      await promise
    }
  })

  it('takes the newer file if a key has a value and an error', async () => {
    const { value, error, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    await error.set('a', new Uint8Array(5))
    const dates = { dateUsed: DATE, size: 0 }
    await stat.set('a', { ...dates, dateModified: DATE + 1 })
    await stat.set('a', { ...dates, dateModified: DATE, hasError: true })
    expect(await stat.get('a')).toMatchObject({ size: 3, hasError: false })
    await stat.set('a', { ...dates, dateModified: DATE + 2, hasError: true })
    expect(await stat.get('a')).toMatchObject({ size: 5, hasError: true })
    expect(await stat.getKeys()).toEqual(['a'])
    expect((await stat.getEntries()).size).toBe(1)
  })

  it('works without a storage for errors, but refuses the stat of an error', async () => {
    const { value } = createStorages()
    const stat = new FileStatStorage({ storages: { value } })
    await value.set('a', new Uint8Array(3))
    const statA = { dateModified: DATE, dateUsed: DATE, size: 3 }
    await stat.set('a', statA)
    expect(await stat.get('a')).toEqual({ ...statA, hasError: false })
    expect(await stat.getKeys()).toEqual(['a'])
    await expect(stat.set('a', { ...statA, hasError: true })).rejects.toThrow(
      '[FileStatStorage][set] the stat of key (a) has an error, while no error storage is set',
    )
  })

  it('set rejects if the file does not exist', async () => {
    const { stat } = createStorages()
    await expect(
      stat.set('a', { dateModified: DATE, dateUsed: DATE, size: 3 }),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects if the system cannot read the dates of a file', async () => {
    const { value, stat } = createStorages()
    await value.set('a', new Uint8Array(3))
    const error: NodeJS.ErrnoException = new Error('permission denied')
    error.code = 'EACCES'
    vi.spyOn(fs.promises, 'stat').mockRejectedValue(error)
    await expect(stat.get('a')).rejects.toBe(error)
    await expect(stat.getEntries()).rejects.toBe(error)
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./FileStatStorage.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1237)
  })
})
