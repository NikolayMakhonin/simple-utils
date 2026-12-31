import type { CacheOptions } from 'src/common/cache/CacheOptions'
import { getHashKey } from 'src/common/cache/getHashKey'
import type { CacheStat } from 'src/common/cache/types'
import {
  type ConverterAsync,
  type ConvertToAsync,
  createConverterErrorToGzip,
  createConverterJsonGzip,
} from 'src/common/converter'
import type { CompressGzipOptions } from 'src/common/gzip/compressGzipSync'
import type { NumberRange } from 'src/common/types/common'
import { createConverterSubPath } from './createConverterSubPath'
import { FileStatStorage } from './FileStatStorage'
import { FileStorage } from './FileStorage'

export type FileCacheOptions<Input, Value> = {
  /**
   * The folder of the files. The cache creates it if it is missing. Each cache needs a folder of its own that lies in the
   * folder of no other cache. Otherwise, one cache could give or delete the values of the other.
   * Several processes can use the same cache at the same time. But a process does not notice what the others do to a value
   * after it has used this value itself, so it can create a value again that another process has renewed. And with
   * totalSize, it counts only the files that it has used or added itself and those that were there when it first had no
   * kept value to give, so all files together can become larger than totalSize allows
   */
  dir: string
  /**
   * The folder of the temporary files. The cache writes each file there first and then moves it into dir, so both folders
   * must be on the same device. Otherwise, each write fails with EXDEV. Several caches can share one tmpDir
   */
  tmpDir: string
  /** The limits of the size of all files in bytes. They work as in CacheOptions. Default: no limit */
  totalSize?: null | NumberRange
  /**
   * Gives the key of an input. Inputs with equal keys share one value.
   * The key becomes the name of a file, and each slash in it leads into a subfolder. So it may contain only characters that
   * the system allows in a name. In Windows, for example, a write for a key with a colon fails with ENOENT.
   * Two keys must not lead to the same file. The cache throws for a key such as `a//b`, which leads to the file of `a/b`.
   * But it does not notice keys that differ only in letter case, such as `A` and `a`. In Windows and macOS, they share a
   * file, so one of them can get the value of the other.
   * Default: getHashKey, whose keys have none of these problems
   */
  converterInput?: null | ConvertToAsync<Input, string>
  /**
   * Gives the bytes that the file of a value holds. Default: the JSON text of the value, with compressOptions as gzip.
   * With this default, the cache does not keep a value that JSON cannot hold exactly, for example one with a Date, an
   * object of a class, or NaN inside. The console then gets a warning
   */
  converterValue?: null | ConverterAsync<Value, Uint8Array>
  /**
   * If true, the cache also keeps an error that the function throws, and later calls with the same input throw it. An
   * AbortError is never kept, because an abort says nothing about the input.
   * A kept error has the same name, message, stack, cause, and other own enumerable properties. A TimeoutError,
   * a WorkerError, and an AggregateError with its errors keep their class, and any other error is a plain Error. So
   * check its name and not its class.
   * Default: false
   */
  cacheErrors?: null | boolean
  /** Tells by its stat whether a value or an error is out of date, as in CacheOptions. Default: nothing expires */
  isExpired?: null | ((stat: CacheStat) => boolean)
  /** The gzip compression of the files. Values are compressed only without converterValue. Default: no compression */
  compressOptions?: null | CompressGzipOptions
}

/** Creates the options for a Cache that keeps each value in a file of its own */
export function createFileCacheOptions<Input, Value>({
  dir,
  tmpDir,
  totalSize,
  converterInput,
  converterValue,
  cacheErrors,
  isExpired,
  compressOptions,
}: FileCacheOptions<Input, Value>): CacheOptions<
  Input,
  Value,
  unknown,
  CacheStat,
  string,
  Uint8Array,
  Uint8Array
> {
  function createStorage(suffix: string): FileStorage {
    const converterSubPath = createConverterSubPath({ suffix })
    return new FileStorage({ dir, tmpDir, converterSubPath })
  }

  const value = createStorage('.value')
  const error = cacheErrors ? createStorage('.error') : null
  return {
    converterInput: converterInput ?? getHashKey,
    converterValue: converterValue ?? createConverterJsonGzip(compressOptions),
    converterError: createConverterErrorToGzip(compressOptions),
    storages: {
      value,
      error,
      stat: new FileStatStorage({ storages: { value, error } }),
    },
    totalSize,
    getSize: {
      value: bytes => bytes.byteLength,
      error: bytes => bytes.byteLength,
      // A stat takes no bytes, because it stands in the dates of the file
      stat: () => 0,
    },
    isExpired,
  }
}
