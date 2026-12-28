import * as fs from 'fs'
import type { IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import type { CacheStat, IStorageDb } from 'src/common/cache/types'
import { poolFs } from 'src/node/fs/poolFs'
import { getFileStoragePath, type IFileStorage } from './FileStorage'
import { ignoreMissing } from './helpers'

export type FileStatStorageOptions = {
  /** The storages that keep the values and the errors of the same cache */
  storages: {
    value: IFileStorage
    error?: null | IFileStorage
  }
  /** Limits how many files are in use at the same time. Default: poolFs */
  pool?: null | IPool
}

/**
 * Keeps the stats of a cache without files of its own, in what the system knows about the file of each value or error. The
 * date of the last change of this file is dateModified, the date of its last access is dateUsed, and its size is the size.
 * So a stat exists as long as this file. The method `set` changes only the two dates, and it rejects if the file does not
 * exist. The method `delete` does nothing.
 * Nothing stays in memory, so every method gives the present state of the files
 */
export class FileStatStorage implements IStorageDb<string, CacheStat> {
  readonly #options: FileStatStorageOptions

  constructor(options: FileStatStorageOptions) {
    this.#options = options
  }

  async set(
    key: string,
    { dateModified, dateUsed, hasError }: CacheStat,
  ): Promise<void> {
    const { value, error } = this.#options.storages
    const storage = hasError ? error : value
    if (storage == null) {
      throw new Error(
        `[FileStatStorage][set] the stat of key (${key}) has an error, while no error storage is set`,
      )
    }
    const filePath = getFileStoragePath(storage.options, key)
    await this.#run(() =>
      fs.promises.utimes(filePath, new Date(dateUsed), new Date(dateModified)),
    )
  }

  async get(key: string): Promise<CacheStat | undefined> {
    const { value, error } = this.#options.storages
    const filePathValue = getFileStoragePath(value.options, key)
    const filePathError = error && getFileStoragePath(error.options, key)
    const [statValue, statError] = await this.#run(() =>
      Promise.all([getFileStat(filePathValue), getFileStat(filePathError)]),
    )
    // Both files exist if the process ended after it had written the new one and before it deleted the old one
    const hasError =
      statError != null && !(statValue && statValue.mtimeMs > statError.mtimeMs)
    const stat = hasError ? statError : statValue
    return (
      stat && {
        // Linux gives 1735100000122.999 for a date that was set as 1735100000123
        dateModified: Math.round(stat.mtimeMs),
        dateUsed: Math.round(stat.atimeMs),
        size: stat.size,
        hasError,
      }
    )
  }

  delete(_key: string): void {
    // The stat disappears with its file
  }

  async getKeys(): Promise<string[]> {
    const { value, error } = this.#options.storages
    const [keysValue, keysError] = await Promise.all([
      value.getKeys(),
      error?.getKeys(),
    ])
    return Array.from(new Set([...keysValue, ...(keysError ?? [])]))
  }

  async getEntries(): Promise<Map<string, CacheStat>> {
    const entries = new Map<string, CacheStat>()
    const keys = await this.getKeys()
    await Promise.all(
      keys.map(async key => {
        const stat = await this.get(key)
        // The file can disappear in the meantime
        if (stat != null) {
          entries.set(key, stat)
        }
      }),
    )
    return entries
  }

  /** Runs func in a slot of the pool */
  #run<Result>(func: () => Promise<Result>): Promise<Result> {
    return poolRunWait({ pool: this.#options.pool ?? poolFs, count: 1, func })
  }
}

/** Gives undefined without a path, or if the file does not exist */
async function getFileStat(
  filePath: null | undefined | string,
): Promise<fs.Stats | undefined> {
  return filePath == null
    ? undefined
    : fs.promises.stat(filePath).catch(ignoreMissing)
}
