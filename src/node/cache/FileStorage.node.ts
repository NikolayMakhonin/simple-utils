import * as fs from 'fs'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool } from 'src/common/async/pool/Pool'
import { delay } from 'src/common/async/wait/delay'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import {
  type CacheConverterSubPathOptions,
  createConverterSubPath,
} from './createConverterSubPath'
import {
  FileStorage,
  type FileStorageOptions,
  getFileStoragePath,
} from './FileStorage'

const DIR_TMP = `-tmp/-test/FileStorage/${process.pid}`
const DIR_STORAGE = `${DIR_TMP}/storage`

function createStorage(
  options?: null | CacheConverterSubPathOptions,
  storageOptions?: Partial<FileStorageOptions>,
): FileStorage {
  return new FileStorage({
    dir: DIR_STORAGE,
    tmpDir: `${DIR_TMP}/tmp`,
    converterSubPath: createConverterSubPath({ suffix: '.value', ...options }),
    ...storageOptions,
  })
}

/** Checks that every method throws for a key that has no file of its own */
async function testKeyWithoutFile(
  storage: FileStorage,
  key: string,
): Promise<void> {
  const message = `[getFileStoragePath] the key (${key}) has no file of its own`
  expect(() => getFileStoragePath(storage.options, key)).toThrow(message)
  await expect(storage.get(key)).rejects.toThrow(message)
  await expect(storage.set(key, new Uint8Array([1]))).rejects.toThrow(message)
  await expect(storage.delete(key)).rejects.toThrow(message)
}

beforeEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
})

describe('getFileStoragePath', () => {
  it('a key cannot reach a file outside of dir', async () => {
    const storage = createStorage()
    const fileOutside = path.join(DIR_TMP, 'outside.value')
    await fs.promises.mkdir(DIR_TMP, { recursive: true })
    await fs.promises.writeFile(fileOutside, 'outside')

    const keys = [
      '../outside',
      'a/../../outside',
      '..\\outside',
      'a\\..\\..\\outside',
    ]
    for (const key of keys) {
      await testKeyWithoutFile(storage, key)
    }
    expect(await fs.promises.readFile(fileOutside, 'utf8')).toBe('outside')
  })

  it('throws for a key whose file belongs to another key', async () => {
    const storage = createStorage()
    for (const key of ['a//b', 'a\\b', '/a', 'a/../b', './a', 'a/./b']) {
      await testKeyWithoutFile(storage, key)
    }
    const storageSplit = createStorage({ splitKeyLetters: 1 })
    await testKeyWithoutFile(storageSplit, 'a/b')
    // Without a suffix, these are the paths of folders
    const storageNoSuffix = createStorage({ suffix: null })
    await testKeyWithoutFile(storageNoSuffix, '.')
    await testKeyWithoutFile(storageNoSuffix, '..')
  })

  it('the error names the key that converterSubPath gives for the file', () => {
    const { options } = createStorage()
    expect(() => getFileStoragePath(options, 'a//b')).toThrow(
      '; key of this file by converterSubPath: a/b',
    )
    // This converter is wrong, because it never gives the key back
    const converterSubPath = { to: (key: string) => key, from: () => null }
    expect(() =>
      getFileStoragePath({ dir: DIR_STORAGE, converterSubPath }, 'a'),
    ).toThrow('; key of this file by converterSubPath: null')
  })

  it('gives each other key its own file inside dir', () => {
    const { options } = createStorage()
    for (const key of ['', 'a', 'a/b', 'a/', '..b', 'a..', 'a b']) {
      expect(getFileStoragePath(options, key)).toBe(
        path.join(DIR_STORAGE, `${key}.value`),
      )
    }
  })
})

describe('FileStorage', () => {
  it('works like a Map', async () => {
    const storage = createStorage()
    expect(await storage.getKeys()).toEqual([])
    expect(await storage.get('a')).toBeUndefined()
    await storage.delete('a')

    await storage.set('a', new Uint8Array([1]))
    await storage.set('b/c', new Uint8Array())
    await storage.set('a', new Uint8Array([2, 3]))
    // The strict comparison also refuses a Buffer
    expect(await storage.get('a')).toStrictEqual(new Uint8Array([2, 3]))
    expect(await storage.get('b/c')).toStrictEqual(new Uint8Array())
    expect(new Set(await storage.getKeys())).toEqual(new Set(['a', 'b/c']))

    await storage.delete('a')
    expect(await storage.get('a')).toBeUndefined()
    expect(await storage.getKeys()).toEqual(['b/c'])
    await storage.clear()
    expect(await storage.getKeys()).toEqual([])
  })

  it.each<CacheConverterSubPathOptions>([
    { prefix: 'p-' },
    { prefix: 'p/' },
    { prefix: '/p/' },
    { splitKeyLetters: 2 },
  ])('getKeys finds the files of a converter with %j', async options => {
    const storage = createStorage(options)
    const keys = ['a', 'abc', 'abcd']
    for (const key of keys) {
      await storage.set(key, new Uint8Array([1]))
    }
    expect(new Set(await storage.getKeys())).toEqual(new Set(keys))
  })

  it('getKeys leaves out folders and files that belong to no key', async () => {
    const storage = createStorage()
    await storage.set('a', new Uint8Array([1]))
    await fs.promises.mkdir(path.join(DIR_STORAGE, 'folder.value'))
    await fs.promises.writeFile(path.join(DIR_STORAGE, 'other.txt'), '')
    expect(await storage.getKeys()).toEqual(['a'])
  })

  it('only a missing file counts as a missing value, and each other error is thrown', async () => {
    const storage = createStorage()
    await fs.promises.mkdir(path.join(DIR_STORAGE, 'folder.value'), {
      recursive: true,
    })
    await expect(storage.get('folder')).rejects.toMatchObject({
      code: 'EISDIR',
    })
    await expect(storage.delete('folder')).rejects.toThrow()

    await fs.promises.rm(DIR_STORAGE, { recursive: true })
    await fs.promises.writeFile(DIR_STORAGE, 'a file in place of the folder')
    await expect(storage.getKeys()).rejects.toMatchObject({ code: 'ENOTDIR' })
  })

  it('getTempFileName names the temporary files', async () => {
    const storage = createStorage(null, {
      getTempFileName: key => `the new file of ${key}`,
    })
    const rename = vi.spyOn(fs.promises, 'rename')
    await storage.set('a', new Uint8Array([1]))
    expect(rename).toHaveBeenLastCalledWith(
      path.join(DIR_TMP, 'tmp', 'the new file of a'),
      path.join(DIR_STORAGE, 'a.value'),
    )
  })

  it('each operation waits for a slot of the pool', async () => {
    const pool = new Pool(1)
    const storage = createStorage(null, { pool })
    const operations = [
      () => storage.set('a', new Uint8Array([1])),
      () => storage.get('a'),
      () => storage.getKeys(),
      () => storage.delete('a'),
    ]
    for (const operation of operations) {
      pool.hold(1)
      const onEnd = vi.fn()
      const promise = operation().then(onEnd)
      await delay(20)
      expect(onEnd).not.toHaveBeenCalled()
      pool.release(1)
      await promise
    }
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./FileStorage.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1427)
  })
})
