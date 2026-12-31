import * as fs from 'fs'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Cache } from 'src/common/cache/Cache'
import { getHashKey } from 'src/common/cache/getHashKey'
import { isGzipCompressed } from 'src/common/gzip/decompressGzipSync'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import {
  createFileCacheOptions,
  type FileCacheOptions,
} from './createFileCacheOptions'

const DIR_TMP = `-tmp/-test/createFileCacheOptions/${process.pid}`
const DIR = `${DIR_TMP}/cache`

type Options = Partial<FileCacheOptions<string, unknown>>

/** Creates a new cache for the same files, as another process does */
function createCache(options?: Options) {
  return new Cache(
    createFileCacheOptions<string, unknown>({
      dir: DIR,
      tmpDir: `${DIR_TMP}/tmp`,
      ...options,
    }),
  )
}

async function getFileNames(): Promise<Set<string>> {
  return new Set(await fs.promises.readdir(DIR))
}

function fail(error: unknown): () => never {
  return () => {
    throw error
  }
}

/** With this option, the input itself is the name of the file */
const INPUT_AS_KEY: Options = { converterInput: input => input }

describe('createFileCacheOptions', () => {
  beforeEach(async () => {
    await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  })

  it('keeps each value as JSON in a file with the hash of the input as its name', async () => {
    const value = { a: 1, b: null }
    expect(await createCache().getOrCreate('a', () => value)).toBe(value)
    const fileName = `${getHashKey('a')}.value`
    expect(await getFileNames()).toEqual(new Set([fileName]))
    const text = await fs.promises.readFile(path.join(DIR, fileName), 'utf8')
    expect(JSON.parse(text)).toEqual(value)

    const func = vi.fn()
    expect(await createCache().getOrCreate('a', func)).toEqual(value)
    expect(func).not.toHaveBeenCalled()
  })

  it('does not keep a value that JSON would change, so every call gets the value of func', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const value = { date: new Date(0) }
    const func = vi.fn(() => value)
    for (let i = 0; i < 2; i++) {
      expect(await createCache(INPUT_AS_KEY).getOrCreate('a', func)).toBe(value)
    }
    expect(func).toHaveBeenCalledTimes(2)
    expect(consoleWarn).toHaveBeenLastCalledWith(
      '[Cache] storing the value of func failed for key',
      'a',
      new Error('[converterJson] an object of class Date is not a JSON value'),
    )
  })

  it('cacheErrors: keeps the errors in files too', async () => {
    const error: NodeJS.ErrnoException = new TypeError('the failure of func')
    error.code = 'E_TEST'
    const options: Options = {
      ...INPUT_AS_KEY,
      cacheErrors: true,
      // With a limit, the cache also needs the size of the error
      totalSize: [0, 10_000],
    }
    await expect(
      createCache(options).getOrCreate('a', fail(error)),
    ).rejects.toBe(error)
    expect(await getFileNames()).toEqual(new Set(['a.error']))
    await expect(
      createCache(options).getOrCreate('a', () => 1),
    ).rejects.toMatchObject({
      name: 'TypeError',
      message: 'the failure of func',
      code: 'E_TEST',
    })
  })

  it('without cacheErrors, keeps no errors', async () => {
    const error = new Error('the failure of func')
    await expect(createCache().getOrCreate('a', fail(error))).rejects.toBe(
      error,
    )
    expect(await createCache().getOrCreate('a', () => 1)).toBe(1)
  })

  it('totalSize limits the size of all files in bytes', async () => {
    const cache = createCache({ ...INPUT_AS_KEY, totalSize: [10, 30] })
    for (const input of ['a', 'b', 'c']) {
      // With its quotes, the JSON of this value has 10 bytes
      await cache.getOrCreate(input, () => '12345678')
    }
    expect(await getFileNames()).toEqual(
      new Set(['a.value', 'b.value', 'c.value']),
    )
    // Without a, the size is 30, and without b, it is 20
    await cache.getOrCreate('d', () => '12345678')
    expect(await getFileNames()).toEqual(new Set(['c.value', 'd.value']))
  })

  it('delete and clear remove the files', async () => {
    const cache = createCache({ ...INPUT_AS_KEY, cacheErrors: true })
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    await cache.getOrCreate('c', () => 1)
    await cache.delete('a')
    expect(await getFileNames()).toEqual(new Set(['b.error', 'c.value']))
    await cache.clear()
    expect(await getFileNames()).toEqual(new Set())
  })

  it('isExpired decides whether a value is out of date', async () => {
    const isExpired = vi.fn(() => true)
    const date = Date.now()
    await createCache().getOrCreate('a', () => 1)
    const cache = createCache({ isExpired })
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
    expect(isExpired.mock.calls).toEqual([
      [
        {
          dateModified: expect.closeTo(date, -4) as number,
          dateUsed: expect.closeTo(date, -4) as number,
          size: 1,
          hasError: false,
        },
      ],
    ])
  })

  it('converterValue gives the bytes of the files', async () => {
    const options: Options = {
      ...INPUT_AS_KEY,
      converterValue: {
        to: value => new TextEncoder().encode(`custom ${String(value)}`),
        from: bytes => new TextDecoder().decode(bytes).replace('custom ', ''),
      },
    }
    await createCache(options).getOrCreate('a', () => 'text')
    const bytes = await fs.promises.readFile(path.join(DIR, 'a.value'))
    expect(bytes.toString()).toBe('custom text')
    expect(await createCache(options).getOrCreate('a', () => '')).toBe('text')
  })

  it('compressOptions: compresses the files of values and errors', async () => {
    const options: Options = {
      ...INPUT_AS_KEY,
      cacheErrors: true,
      compressOptions: { level: 6 },
    }
    const value = 'a'.repeat(1000)
    const error = new Error('the failure of func')
    await createCache(options).getOrCreate('a', () => value)
    await expect(
      createCache(options).getOrCreate('b', fail(error)),
    ).rejects.toBe(error)
    for (const fileName of ['a.value', 'b.error']) {
      const bytes = await fs.promises.readFile(path.join(DIR, fileName))
      expect(isGzipCompressed(bytes)).toBe(true)
    }
    expect(await createCache(options).getOrCreate('a', () => '')).toBe(value)
    await expect(
      createCache(options).getOrCreate('b', () => 1),
    ).rejects.toMatchObject({ message: 'the failure of func' })
  })

  it('a damaged file gives way to a new value', async () => {
    await createCache(INPUT_AS_KEY).getOrCreate('a', () => 1)
    await fs.promises.writeFile(path.join(DIR, 'a.value'), 'no JSON')
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const cache = createCache(INPUT_AS_KEY)
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
    expect(consoleWarn).toHaveBeenCalledTimes(1)
    expect(await createCache(INPUT_AS_KEY).getOrCreate('a', () => 3)).toBe(2)
  })

  it('throws for a key that shares its file with another key', async () => {
    await expect(
      createCache(INPUT_AS_KEY).getOrCreate('a//b', () => 1),
    ).rejects.toThrow('[FileStorage][getPath] the key (a//b) has no file')
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createFileCacheOptions.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(716)
  })
})
