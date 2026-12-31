import { isAbortError } from 'src/common/async/abort/isAbortError'
import { Locker, LockerWithId } from 'src/common/async/Locker'
import { promiseAllWait } from 'src/common/async/promise/promiseAllWait'
import { clockReal, type IClock } from 'src/common/time/clock'
import type { NumberRange, PromiseLikeOrValue } from 'src/common/types/common'
import type { CacheOptions } from './CacheOptions'
import { CacheStats } from './CacheStats'
import { type Kept, readStored, warnNotStored } from './helpers'
import type { CacheStat, ICache, ICacheStats } from './types'

/**
 * A cache that keeps its values in storages of your choice, for example in memory or in files.
 * Calls with the same key run one after another. So if several calls of getOrCreate come at the same time, the later ones
 * get the value that the func of the first one has given. For the same reason, func must never wait for a call of the
 * cache with its own key. That call waits for the end of func, so neither of them would ever end.
 * If a storage fails before func runs, getOrCreate throws the error of the storage, because the cache cannot tell then
 * whether it keeps a value. Once func has run, the caller gets its value or its error, also if the cache fails to keep
 * it. The console then gets a warning, and the next call with the same key can run func again. A failure to store the
 * date of use also gives only a warning.
 * Stored data that a converter cannot read counts as not kept, and the console gets a warning.
 * Without a converter, the value undefined is not kept, because a storage gives undefined for a key that it does not have
 */
export class Cache<
  Input,
  Value,
  FuncError = unknown,
  Key = Input,
  ValueStored = Value,
  ErrorStored = FuncError,
  StatStored = CacheStat,
> implements ICache<Input, Value> {
  readonly #options: CacheOptions<
    Input,
    Value,
    FuncError,
    CacheStat,
    Key,
    ValueStored,
    ErrorStored,
    StatStored
  >
  readonly #clock: IClock
  readonly #locker = new LockerWithId<Key>()
  readonly #evictionLocker = new Locker()
  readonly #stats: ICacheStats<Key, CacheStat>

  constructor(
    options: CacheOptions<
      Input,
      Value,
      FuncError,
      CacheStat,
      Key,
      ValueStored,
      ErrorStored,
      StatStored
    >,
  ) {
    const { totalSize } = options
    // The negated comparison also rejects NaN, with which the cache would never evict anything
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
    this.#stats = new CacheStats({
      storage: options.storages.stat,
      converter: options.converterStat,
    })
  }

  async getOrCreate<T extends Value>(
    input: Input,
    func: (input: Input) => PromiseLikeOrValue<T>,
  ): Promise<T> {
    const { converterInput } = this.#options
    // With a wait also for an input that is the key itself, a call with a kept value in memory took 6% longer
    const key = converterInput
      ? await converterInput(input)
      : (input as unknown as Key)

    return this.#locker.lock(key, async () => {
      const statOld = await this.#stats.get(key)

      if (statOld != null && !this.#options.isExpired?.(statOld)) {
        const kept = await this.#read(key, statOld)
        if (kept != null) {
          const dateUsed = this.#clock.date.value()
          try {
            await this.#stats.set(key, { ...statOld, dateUsed })
          } catch (error) {
            warnNotStored(key, 'the date of use', error)
          }
          if (statOld.hasError) {
            throw kept.result
          }
          return kept.result as T
        }
      }

      // A cache with totalSize needs the sizes of all its values to keep the result of func. It reads them here, so that a
      // failed read ends the call before func has done its work
      if (this.#options.totalSize != null) {
        await this.#stats.getTotalSize()
      }

      let value: T
      try {
        value = await func(input)
      } catch (error) {
        await this.#keepError(key, error as FuncError, statOld)
        throw error
      }
      await this.#keepValue(key, value, statOld)
      return value
    })
  }

  async delete(input: Input): Promise<void> {
    const { converterInput } = this.#options
    const key = converterInput
      ? await converterInput(input)
      : (input as unknown as Key)
    return this.#locker.lock(key, () => this.#remove(key))
  }

  /**
   * Removes all values and errors that the cache keeps at the time of the call. A call of getOrCreate that is still
   * running then can add its value after that
   */
  async clear(): Promise<void> {
    const { value, error, stat } = this.#options.storages
    const [keysValue, keysError, keysStat] = await Promise.all([
      value.getKeys(),
      error?.getKeys(),
      stat.getKeys(),
    ])
    const keys = new Set([...keysValue, ...(keysError ?? []), ...keysStat])
    await promiseAllWait(
      Array.from(keys, key => this.#locker.lock(key, () => this.#remove(key))),
    )
  }

  /** Gives the value or the error to which the stat belongs, or null if the cache cannot read it */
  #read(key: Key, { hasError }: CacheStat): Promise<Kept<unknown> | null> {
    const { storages, converterValue, converterError } = this.#options
    return hasError
      ? readStored('error', key, storages.error, converterError)
      : readStored('value', key, storages.value, converterValue)
  }

  /**
   * Keeps a new value of func in place of what the cache keeps for the key. A failure gives only a warning, because the
   * caller should get the value all the same
   */
  async #keepValue(
    key: Key,
    value: Value,
    statOld: CacheStat | null,
  ): Promise<void> {
    const { storages, converterValue, getSize } = this.#options
    try {
      const stored = converterValue
        ? await converterValue.to(value)
        : (value as unknown as ValueStored)
      const size = getSize.value(stored) + getSize.stat()
      await this.#freeUpSpace(size, statOld)
      await promiseAllWait([
        storages.value.set(key, stored),
        storages.error?.delete(key),
      ])
      await this.#keepStat(key, size)
    } catch (error) {
      warnNotStored(key, 'the value of func', error)
    }
  }

  /** Like #keepValue, but for an error of func. Without a storage for errors, it only removes what is kept for the key */
  async #keepError(
    key: Key,
    error: FuncError,
    statOld: CacheStat | null,
  ): Promise<void> {
    const { storages, converterError, getSize } = this.#options
    try {
      // An abort tells nothing about the input. If its error were kept, later calls would throw it without a run of func
      if (storages.error == null || isAbortError(error)) {
        await this.#remove(key)
        return
      }
      const stored = converterError
        ? await converterError.to(error)
        : (error as unknown as ErrorStored)
      const size = getSize.error(stored) + getSize.stat()
      await this.#freeUpSpace(size, statOld)
      await promiseAllWait([
        storages.error.set(key, stored),
        storages.value.delete(key),
      ])
      await this.#keepStat(key, size, true)
    } catch (errorStorage) {
      warnNotStored(key, 'the error of func', errorStorage)
    }
  }

  /** Keeps the stat of a new value or error */
  async #keepStat(key: Key, size: number, hasError?: boolean): Promise<void> {
    const date = this.#clock.date.value()
    await this.#stats.set(key, {
      dateModified: date,
      dateUsed: date,
      size,
      hasError,
    })
  }

  /** Removes the value or the error that the cache keeps for the key, with its stat */
  async #remove(key: Key): Promise<void> {
    const { value, error } = this.#options.storages
    await promiseAllWait([value.delete(key), error?.delete(key)])
    // The stat goes last. As long as it is there, the size of the value counts. So after a failed deletion, a later
    // eviction tries it again
    await this.#stats.set(key, null)
  }

  /** Makes room for a new value or error of a key, whose old stat is statOld. Throws if it is larger than totalSize[1] */
  async #freeUpSpace(
    sizeNew: number,
    statOld: CacheStat | null,
  ): Promise<void> {
    const { totalSize } = this.#options
    if (totalSize == null) {
      return
    }
    // The negated comparison also rejects NaN. With NaN, the total size would stay NaN, and nothing would be evicted again
    if (!(sizeNew >= 0 && sizeNew <= totalSize[1])) {
      throw new Error(
        `[Cache] size (${sizeNew}) of a value or an error should be from 0 to totalSize[1] (${totalSize[1]})`,
      )
    }
    // One eviction at a time. During an eviction, the total size still contains what it is removing. If the next one
    // started then, it would remove as much once more, and ten additions at the same time could empty the cache
    await this.#evictionLocker.lock(() =>
      this.#evict(totalSize, sizeNew - (statOld?.size ?? 0)),
    )
  }

  /** Evicts as totalSize says, if the total size will be too large with sizeAdded, which is about to be added */
  async #evict(
    [totalSizeMin, totalSizeMax]: NumberRange,
    sizeAdded: number,
  ): Promise<void> {
    let totalSize = (await this.#stats.getTotalSize()) + sizeAdded
    if (totalSize <= totalSizeMax) {
      return
    }
    const entries = Array.from(await this.#stats.getEntries())
    entries.sort(compareDateUsed)
    const evictions: Promise<void>[] = []
    for (let i = 0, len = entries.length; i < len; i++) {
      const [key, { size }] = entries[i]
      if (
        // A key with a running or a waiting operation is needed right now. The key of the new value or error is one of them
        !this.#locker.hasQueued(key) &&
        (totalSize > totalSizeMax || totalSize - size > totalSizeMin)
      ) {
        evictions.push(this.#locker.lock(key, () => this.#remove(key)))
        totalSize -= size
      }
    }
    await promiseAllWait(evictions)
  }
}

/** The least recently used entry comes first */
function compareDateUsed(
  [, a]: [unknown, CacheStat],
  [, b]: [unknown, CacheStat],
): number {
  return a.dateUsed < b.dateUsed ? -1 : a.dateUsed > b.dateUsed ? 1 : 0
}
