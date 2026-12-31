import { readStored } from './helpers'
import type { CacheStat, ICacheStats, IStorageDb } from './types'
import type { ConverterAsync } from 'src/common/converter'
import type { PromiseOrValue } from 'src/common/types/common'
import { isPromiseLike } from 'src/common/async/promise/isPromiseLike'

export type CacheStatOptions<Key, Stat extends CacheStat, StatStored> = {
  storage: IStorageDb<Key, StatStored>
  /** Gives the form in which the storage keeps the stats. Default: the storage keeps them as they are */
  converter?: null | ConverterAsync<Stat, StatStored>
}

/**
 * Keeps the stats of a cache in a storage. A call of get or set reads or writes the stat of its key alone, and the first
 * call of getTotalSize or getEntries reads all stats of the storage. If a read fails, the call fails with the same error,
 * and the next call reads the storage again. If only the converter cannot read a stat, this stat counts as absent, and
 * the console gets a warning.
 * A stat that the method set has stored, or that the read of all stats has got, is not read again. So what other code
 * changes in the storage after that has no effect on such a stat, and none on what getTotalSize and getEntries give
 */
export class CacheStats<
  Key,
  Stat extends CacheStat,
  StatStored,
> implements ICacheStats<Key, Stat> {
  readonly #options: CacheStatOptions<Key, Stat, StatStored>
  // The stats that the method set has stored, and those that a read of all stats has got
  readonly #entries = new Map<Key, Stat>()
  // The sum of the sizes of #entries
  #totalSize = 0
  // The read of all stats that runs or has succeeded. Null before the first one, and after a failed one
  #allLoaded: Promise<void> | null = null
  // The keys whose stats the method set has changed since the running read of all stats has started. Null while none runs
  #keysChanged: Set<Key> | null = null

  constructor(options: CacheStatOptions<Key, Stat, StatStored>) {
    this.#options = options
  }

  getTotalSize(): Promise<number> {
    return this.#loadAll().then(() => this.#totalSize)
  }

  get(key: Key): PromiseOrValue<Stat | null> {
    return this.#entries.get(key) ?? this.#read(key)
  }

  async set(key: Key, statNew: Stat | null | undefined): Promise<void> {
    const { storage, converter } = this.#options
    if (statNew == null) {
      await storage.delete(key)
    } else {
      const statStored = converter
        ? await converter.to(statNew)
        : (statNew as unknown as StatStored)
      await storage.set(key, statStored)
    }
    this.#setEntry(key, statNew)
    // A read of all stats that runs now can have got the stat of this key before the change, so it has to leave the key
    // as it is now
    this.#keysChanged?.add(key)
  }

  getEntries(): Promise<ReadonlyMap<Key, Stat>> {
    return this.#loadAll().then(() => this.#entries)
  }

  /** Reads all stats of the storage, once for all calls unless the read fails */
  #loadAll(): Promise<void> {
    this.#allLoaded ??= this.#load().catch((error: unknown) => {
      // The error can be a temporary one, so the next call reads the stats again
      this.#allLoaded = null
      throw error
    })
    return this.#allLoaded
  }

  async #load(): Promise<void> {
    const keysChanged = new Set<Key>()
    this.#keysChanged = keysChanged
    try {
      const entries = await loadStats(this.#options)
      entries.forEach((stat, key) => {
        // The storage can have given this stat before the method set has replaced or removed it
        if (!keysChanged.has(key)) {
          this.#setEntry(key, stat)
        }
      })
    } finally {
      this.#keysChanged = null
    }
  }

  /** Gives the stat that the storage has for the key, or null if it has none that the converter can read */
  async #read(key: Key): Promise<Stat | null> {
    const { storage, converter } = this.#options
    const kept = await readStored('stat', key, storage, converter)
    return kept?.result ?? null
  }

  /** Puts the stat of the key into #entries, or removes it if the stat is null or undefined, and keeps #totalSize right */
  #setEntry(key: Key, stat: Stat | null | undefined): void {
    const entries = this.#entries
    const sizeOld = entries.get(key)?.size ?? 0
    if (stat == null) {
      entries.delete(key)
      this.#totalSize -= sizeOld
    } else {
      entries.set(key, stat)
      this.#totalSize += stat.size - sizeOld
    }
  }
}

/** Gives all stats of the storage that the converter can read, and a warning if it cannot read some */
async function loadStats<Key, Stat extends CacheStat, StatStored>({
  storage,
  converter,
}: CacheStatOptions<Key, Stat, StatStored>): Promise<Map<Key, Stat>> {
  const stats = new Map<Key, Stat>()
  const promises: Promise<void>[] = []
  let failureFirst: undefined | [key: Key, error: unknown]
  const entriesStored = await storage.getEntries()
  const countStored = entriesStored.size
  entriesStored.forEach((statStored, key) => {
    try {
      const stat = converter
        ? converter.from(statStored)
        : (statStored as unknown as Stat)
      if (isPromiseLike(stat)) {
        promises.push(
          stat.then(
            o => {
              stats.set(key, o)
            },
            (error: unknown) => {
              failureFirst ??= [key, error]
            },
          ),
        )
      } else {
        // With a promise for these stats too, the load took 2.6 to 3.6 times as long in Node.js 22
        stats.set(key, stat)
      }
    } catch (error) {
      failureFirst ??= [key, error]
    }
  })
  await Promise.all(promises)
  if (failureFirst != null) {
    // One warning for all of them, because a new version of the converter can fail for every stat of the storage
    console.warn(
      `[Cache] converter.from failed for the stored stats of ${countStored - stats.size} keys, first for key`,
      ...failureFirst,
    )
  }
  return stats
}
