import type { PromiseLikeOrValue } from 'src/common/types/common'
import type {
  CacheStat,
  ICache,
  ICacheStats,
  IStorage,
  IStorageDb,
} from './types'
import type { ConverterAsync, ConvertToAsync } from 'src/common/converter'
import { type IClock, clockReal } from 'src/common/time/clock'
import {
  type ILockerWithId,
  LockerWithId,
  promiseAllWait,
} from 'src/common/async'
import type { NumberRange } from 'src/common/types'
import { CacheStats } from './CacheStats'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'

export type CacheStorages<Key, Value, Error, Stat> = {
  value: IStorage<Key, Value>
  error?: null | IStorage<Key, Error>
  stat: IStorageDb<Key, Stat>
}

export type CacheOptions<
  Input,
  Value,
  Error,
  Stat extends CacheStat,
  Key = Input,
  ValueStored = Value,
  ErrorStored = Error,
  StatStored = Stat,
> = {
  converterInput?: null | ConvertToAsync<Input, Key>
  converterValue?: null | ConverterAsync<Value, ValueStored>
  converterError?: null | ConverterAsync<Error, ErrorStored>
  converterStat?: null | ConverterAsync<Stat, StatStored>
  storages: CacheStorages<Key, ValueStored, ErrorStored, StatStored>
  /**
   * When an added value brings the size of the cache above totalSize[1],
   * the cache evicts its least recently used values until the size is at most totalSize[1],
   * and then evicts each further value whose removal leaves the size above totalSize[0].
   * It keeps the values whose keys are in use, so while many values are in use,
   * or several values are added at the same time, the size can go above totalSize[1].
   * A single value larger than totalSize[1] throws an error
   */
  totalSize?: null | NumberRange
  getSize: {
    value: (value: ValueStored) => number
    error: (error: ErrorStored) => number
    stat: () => number
  }
  isExpired?: null | ((stat: Stat) => boolean)
  clock?: null | IClock
}

/** Compare function for LRU eviction strategy */
function compareLru<Key, Stat extends CacheStat>(
  a: [Key, Stat],
  b: [Key, Stat],
): -1 | 0 | 1 {
  if (a[1].dateUsed !== b[1].dateUsed) {
    return a[1].dateUsed < b[1].dateUsed ? -1 : 1
  }
  if (a[1].size !== b[1].size) {
    return a[1].size < b[1].size ? -1 : 1
  }
  if (a[1].dateModified !== b[1].dateModified) {
    return a[1].dateModified < b[1].dateModified ? -1 : 1
  }
  if (a[0] !== b[0]) {
    return a[0] < b[0] ? -1 : 1
  }
  return 0
}

export class Cache<
  Input,
  Value,
  Error,
  Key,
  ValueStored,
  ErrorStored,
  StatStored,
> implements ICache<Input, Value>
{
  readonly #options: CacheOptions<
    Input,
    Value,
    Error,
    CacheStat,
    Key,
    ValueStored,
    ErrorStored,
    StatStored
  >
  readonly #clock: IClock
  readonly #locker: ILockerWithId<Key>
  readonly #stats: ICacheStats<Key, CacheStat>

  constructor(
    options: CacheOptions<
      Input,
      Value,
      Error,
      CacheStat,
      Key,
      ValueStored,
      ErrorStored,
      StatStored
    >,
  ) {
    const totalSize = options.totalSize
    // The negated comparison also rejects NaN, with which freeUpSpace would never evict
    if (
      totalSize != null &&
      !(totalSize[0] >= 0 && totalSize[0] <= totalSize[1])
    ) {
      throw new Error(
        `[Cache] totalSize [${totalSize[0]}, ${totalSize[1]}]` +
          ' should be [min, max] with 0 <= min <= max',
      )
    }
    this.#options = options
    this.#clock = options.clock ?? clockReal
    this.#locker = new LockerWithId()
    this.#stats = new CacheStats({
      storage: options.storages.stat,
      converter: options.converterStat,
    })
  }

  private async freeUpSpace(
    currentKey: Key,
    sizeOld: number | null | undefined,
    sizeNew: number,
  ): Promise<void> {
    if (this.#options.totalSize == null) {
      return
    }

    const totalSizeMin = this.#options.totalSize[0]
    const totalSizeMax = this.#options.totalSize[1]

    // The negated comparison also rejects NaN, which would turn the total size
    // of the stats into NaN for good, so that the cache would never evict again
    if (!(sizeNew >= 0)) {
      throw new Error(
        `[Cache][freeUpSpace] value size (${sizeNew}) should be a number >= 0`,
      )
    }
    if (sizeNew > totalSizeMax) {
      throw new Error(
        `[Cache][freeUpSpace] value size (${sizeNew}) exceeds maximum total size (${totalSizeMax})`,
      )
    }

    let totalSize = await this.#stats.getTotalSize()
    totalSize += sizeNew - (sizeOld ?? 0)

    if (totalSize <= totalSizeMax) {
      return
    }

    const promises: PromiseLike<void>[] = []

    const stats = await this.#stats.getEntries()
    const statsArray = Array.from(stats.entries())
    statsArray.sort(compareLru)

    for (let i = 0, len = statsArray.length; i < len; i++) {
      const [key, stat] = statsArray[i]
      // Skip the current key: its space contribution is already accounted for
      if (key === currentKey) {
        continue
      }

      // A key with a running or a waiting operation is needed right now, so it is kept
      const hasQueued = this.#locker.hasQueued(key)
      if (hasQueued) {
        continue
      }

      const totalSizeDelta = -stat.size
      if (
        totalSize > totalSizeMax ||
        totalSize + totalSizeDelta > totalSizeMin
      ) {
        promises.push(
          this.#locker.lock(key, async () => {
            await promiseAllWait([
              this.#options.storages.value.delete(key),
              this.#options.storages.error?.delete(key),
            ])
            return this.#stats.set(key, null)
          }),
        )
        totalSize += totalSizeDelta
      }
    }

    await promiseAllWait(promises)
  }

  /**
   * Converts the stored value or error back with converter.from.
   * Returns null when the conversion throws (a corrupted file, an old data format, etc).
   * The result is wrapped in an object, because the result itself can be null
   */
  private async readStored<Result, Stored>(
    key: Key,
    converter: null | undefined | ConverterAsync<Result, Stored>,
    stored: Stored,
  ): Promise<{ result: Result } | null> {
    try {
      return {
        result: converter
          ? await converter.from(stored)
          : (stored as unknown as Result),
      }
    } catch (error) {
      console.warn(
        `[Cache][readStored] converter.from failed` +
          ` for stored data of key (${String(key)})`,
        error,
      )
      return null
    }
  }

  async getOrCreate<T extends Value>(
    input: Input,
    func: (input: Input) => PromiseLikeOrValue<T>,
  ): Promise<T> {
    const key = this.#options.converterInput
      ? await this.#options.converterInput(input)
      : (input as unknown as Key)

    return this.#locker.lock(key, async () => {
      let statOld = await this.#stats.get(key)

      if (
        statOld == null ||
        (this.#options.isExpired != null && this.#options.isExpired(statOld))
      ) {
        // Expired
        await promiseAllWait([
          this.#options.storages.value.delete(key),
          this.#options.storages.error?.delete(key),
          this.#stats.set(key, null),
        ])
        statOld = null
      } else {
        // When readStored returns null, func below recalculates the value
        // and replaces the unreadable data. Without the recalculation,
        // every call for this key would fail on the same data
        if (!statOld.hasError) {
          const storedValue = await this.#options.storages.value.get(key)
          if (storedValue != null) {
            const read = await this.readStored(
              key,
              this.#options.converterValue,
              storedValue,
            )
            if (read != null) {
              await this.#stats.set(key, {
                ...statOld,
                dateUsed: this.#clock.date.value(),
              })
              return read.result as T
            }
          }
        } else {
          const storedError = await this.#options.storages.error?.get(key)
          if (storedError != null) {
            const read = await this.readStored(
              key,
              this.#options.converterError,
              storedError,
            )
            if (read != null) {
              await this.#stats.set(key, {
                ...statOld,
                dateUsed: this.#clock.date.value(),
              })
              throw read.result
            }
          }
        }
      }

      let value: T = null!
      let funcError: any = null
      let funcThrew = false
      try {
        value = await func(input)
      } catch (error) {
        funcError = error
        funcThrew = true
      }

      if (funcThrew) {
        try {
          await this.storeError(key, statOld?.size, funcError)
        } catch (error) {
          // The error of func is the result of this call.
          // A failure to store that error must not take its place
          console.warn(
            '[Cache][getOrCreate] storing the error of func failed' +
              ` for key (${String(key)})`,
            error,
          )
        }
        throw funcError
      }

      const storedValue = this.#options.converterValue
        ? await this.#options.converterValue.to(value)
        : (value as unknown as ValueStored)
      const size =
        this.#options.getSize.value(storedValue) + this.#options.getSize.stat()
      await this.freeUpSpace(key, statOld?.size, size)
      await promiseAllWait([
        this.#options.storages.value.set(key, storedValue),
        this.#options.storages.error?.delete(key),
      ])
      const date = this.#clock.date.value()
      const statNew: CacheStat = {
        dateModified: date,
        dateUsed: date,
        size,
      }
      await this.#stats.set(key, statNew)
      return value
    })
  }

  /**
   * Stores the error of func as the cached result of the key.
   * When the cache keeps no errors, deletes the value and the stat of the key,
   * so that the next call for the key runs func again
   */
  private async storeError(
    key: Key,
    sizeOld: number | null | undefined,
    funcError: Error,
  ): Promise<void> {
    if (this.#options.storages.error == null) {
      await promiseAllWait([
        this.#options.storages.value.delete(key),
        this.#stats.set(key, null),
      ])
      return
    }
    const storedError = this.#options.converterError
      ? await this.#options.converterError.to(funcError)
      : (funcError as unknown as ErrorStored)
    const size =
      this.#options.getSize.error(storedError) + this.#options.getSize.stat()
    await this.freeUpSpace(key, sizeOld, size)
    await promiseAllWait([
      this.#options.storages.error.set(key, storedError),
      this.#options.storages.value.delete(key),
    ])
    const date = this.#clock.date.value()
    const statNew: CacheStat = {
      dateModified: date,
      dateUsed: date,
      size,
      hasError: true,
    }
    await this.#stats.set(key, statNew)
  }

  async delete(input: Input): Promise<void> {
    const key = this.#options.converterInput
      ? await this.#options.converterInput(input)
      : (input as unknown as Key)
    return this.#locker.lock(key, async () => {
      await promiseAllWait([
        this.#options.storages.value.delete(key),
        this.#options.storages.error?.delete(key),
        this.#stats.set(key, null),
      ])
    })
  }

  /**
   * Deletes all cache entries at this moment.
   * But does not prevent new entries from being added during the clearing process
   */
  async clear(): Promise<void> {
    const [keysValue, keysError, keysStat] = await Promise.all([
      this.#options.storages.value.getKeys(),
      this.#options.storages.error?.getKeys(),
      this.#options.storages.stat.getKeys(),
    ])
    const keys = new Set([...keysValue, ...(keysError ?? []), ...keysStat])
    const promises: Promise<void>[] = []
    keys.forEach(key => {
      const promiseOrValue = this.#locker.lock(key, async () => {
        const innerPromises: PromiseLike<void>[] = []
        const valueDeleteResult = this.#options.storages.value.delete(key)
        if (isPromiseLike(valueDeleteResult)) {
          innerPromises.push(valueDeleteResult)
        }
        const errorDeleteResult = this.#options.storages.error?.delete(key)
        if (isPromiseLike(errorDeleteResult)) {
          innerPromises.push(errorDeleteResult)
        }
        const statSetResult = this.#stats.set(key, null)
        if (isPromiseLike(statSetResult)) {
          innerPromises.push(statSetResult)
        }
        await promiseAllWait(innerPromises)
      })
      if (isPromiseLike(promiseOrValue)) {
        promises.push(promiseOrValue)
      }
    })
    await promiseAllWait(promises)
  }
}
