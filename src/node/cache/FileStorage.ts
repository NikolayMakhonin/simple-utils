import * as fs from 'fs'
import * as path from 'path'
import type { IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { promiseAllWait } from 'src/common/async/promise/promiseAllWait'
import type { IStorage } from 'src/common/cache/types'
import type { Converter } from 'src/common/converter'
import { poolFs } from 'src/node/fs/poolFs'
import { readDirRecursive } from 'src/node/fs/readDirRecursive'
import { generateTempFileName } from './generateTempFileName'
import { ignoreMissing } from './helpers'
import { writeFileThroughTmp } from './writeFileThroughTmp'

export type FileStorageOptionsBase = {
  /** The folder of the files. The storage creates it if it is missing */
  dir: string
  /**
   * Converts a key to the path of its file, and this path back to the key. The path is relative to dir and has forward
   * slashes. For a path that belongs to no key, `from` gives null
   */
  converterSubPath: Converter<string, string, string, string | null>
}

export type FileStorageOptions = FileStorageOptionsBase & {
  /**
   * The folder of the temporary files. The storage writes each file there first and then moves it into dir, so both
   * folders must be on the same device. Otherwise, each write fails with EXDEV. Several storages can share one tmpDir
   */
  tmpDir: string
  /**
   * Gives the name of the temporary file for a write. Each call has to give another name, also in other processes with
   * the same tmpDir. Default: generateTempFileName
   */
  getTempFileName?: null | ((key: string) => string)
  /** Limits how many files are in use at the same time. Default: poolFs */
  pool?: null | IPool
}

/** A storage that keeps each value in a file of its own */
export interface IFileStorage extends IStorage<string, Uint8Array> {
  readonly options: FileStorageOptionsBase
}

/**
 * Keeps each value in a file of its own. Several processes can use the same folder, because a reader always gets a whole
 * value, the old one or the new one.
 * Two keys must never share a file, because one of them would then get the value of the other. So the methods throw for a
 * key whose path leads out of dir, and for a key that does not come back from its path. With createConverterSubPath, for
 * example, `a//b` leads to the file of `a/b`. The storage does not notice keys that differ only in letter case, such as
 * `A` and `a`. In Windows and macOS, they share a file
 */
export class FileStorage implements IFileStorage {
  readonly #options: FileStorageOptions

  constructor(options: FileStorageOptions) {
    this.#options = options
  }

  get options(): FileStorageOptionsBase {
    return this.#options
  }

  async set(key: string, value: Uint8Array): Promise<void> {
    const { tmpDir, getTempFileName, pool } = this.#options
    const filePath = getFileStoragePath(this.#options, key)
    const tmpFileName = getTempFileName
      ? getTempFileName(key)
      : generateTempFileName()
    const tmpPath = path.join(tmpDir, tmpFileName)
    await writeFileThroughTmp(filePath, tmpPath, value, pool)
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    const filePath = getFileStoragePath(this.#options, key)
    const data = await this.#run(() => fs.promises.readFile(filePath))
    // A Buffer is a Uint8Array too, but its method slice makes no copy. So the caller gets a real Uint8Array over the same
    // memory. With a copy of the bytes, a read of 10 MB took 1.4 to 1.7 times as long
    return data && new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  }

  async delete(key: string): Promise<void> {
    const filePath = getFileStoragePath(this.#options, key)
    await this.#run(() => fs.promises.unlink(filePath))
  }

  async clear(): Promise<void> {
    const keys = await this.getKeys()
    await promiseAllWait(keys.map(key => this.delete(key)))
  }

  async getKeys(): Promise<string[]> {
    const { dir, converterSubPath, pool } = this.#options
    const entries = await readDirRecursive(dir, pool).catch(ignoreMissing)
    const keys: string[] = []
    for (const [subPath, entry] of entries ?? []) {
      const key = entry.isFile() ? converterSubPath.from(subPath) : null
      if (key != null) {
        keys.push(key)
      }
    }
    return keys
  }

  /** Runs a file operation in a slot of the pool. Gives undefined if the file does not exist */
  #run<Result>(func: () => Promise<Result>): Promise<Result | undefined> {
    const pool = this.#options.pool ?? poolFs
    return poolRunWait({ pool, count: 1, func }).catch(ignoreMissing)
  }
}

/**
 * Gives the path of the file that keeps the value of a key. Throws if the key has no file of its own, because its path
 * leads out of dir, or because the key does not come back from its path
 */
export function getFileStoragePath(
  { dir, converterSubPath }: FileStorageOptionsBase,
  key: string,
): string {
  const filePath = path.join(dir, converterSubPath.to(key))
  // The path in the form in which readDirRecursive gives it to getKeys
  const subPath = path.relative(dir, filePath).replaceAll(path.sep, '/')
  const isOutside = subPath === '..' || subPath.startsWith('../')
  const keyOfFile = isOutside ? null : converterSubPath.from(subPath)
  if (keyOfFile !== key) {
    throw new Error(
      `[getFileStoragePath] the key (${key}) has no file of its own in dir (${dir}); filePath: ${filePath}; key of this file by converterSubPath: ${keyOfFile}`,
    )
  }
  return filePath
}
