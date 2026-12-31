import type { ConverterAsync, ConvertToAsync } from 'src/common/converter'
import type { IClock } from 'src/common/time/clock'
import type { NumberRange } from 'src/common/types/common'
import type { CacheStat, IStorage, IStorageDb } from './types'

/** Where a cache keeps its data. For each key, it keeps a value or an error, never both, and a stat */
export type CacheStorages<Key, ValueStored, ErrorStored, StatStored> = {
  value: IStorage<Key, ValueStored>
  /**
   * For the errors that func throws. Later calls with the same key throw a kept error again and do not run their func.
   * An AbortError is never kept, because an abort says nothing about the input. Default: the cache keeps no errors
   */
  error?: null | IStorage<Key, ErrorStored>
  /**
   * It gets a stat only after the value or the error is stored. So it can keep the stat in the same place, for example in
   * the dates of a file
   */
  stat: IStorageDb<Key, StatStored>
}

export type CacheOptions<
  Input,
  Value,
  FuncError = unknown,
  Stat extends CacheStat = CacheStat,
  Key = Input,
  ValueStored = Value,
  ErrorStored = FuncError,
  StatStored = Stat,
> = {
  /**
   * Gives the key of an input. Inputs with equal keys share one value. Keys are compared like those of a Map, so two
   * objects are never equal. Default: the input itself is the key
   */
  converterInput?: null | ConvertToAsync<Input, Key>
  /** Gives the form in which the storage keeps the values. Default: it keeps them as they are */
  converterValue?: null | ConverterAsync<Value, ValueStored>
  /** Like converterValue, but for the errors */
  converterError?: null | ConverterAsync<FuncError, ErrorStored>
  /**
   * Like converterValue, but for the stats. If `from` fails for the stat of a value, the cache cannot use this value any
   * more. The value stays in its storage until the next call with its key replaces it, or until the method clear removes
   * it. Until then, it does not count in totalSize, and no eviction removes it
   */
  converterStat?: null | ConverterAsync<Stat, StatStored>
  storages: CacheStorages<Key, ValueStored, ErrorStored, StatStored>
  /**
   * When a new value or error brings the size of the cache above totalSize[1], the cache evicts the least recently used
   * ones, first until the size is at most totalSize[1], and then each further one whose removal leaves the size above
   * totalSize[0]. So with a lower totalSize[0], evictions come less often.
   * The cache never evicts a key for which a call is running or waiting. So while there are many such keys, or when
   * several values are added at the same time, the size can go above totalSize[1].
   * A value or an error that alone is larger than totalSize[1] is not kept, and the console gets a warning.
   * Default: no limit
   */
  totalSize?: null | NumberRange
  /**
   * How much the stored form of a value or of an error adds to the size of the cache. The size of the stat comes on top of
   * each. The unit is your choice, for example bytes
   */
  getSize: {
    value: (value: ValueStored) => number
    error: (error: ErrorStored) => number
    stat: () => number
  }
  /**
   * Tells by its stat whether a kept value or error is out of date. If it is, a call of getOrCreate runs func again and
   * replaces it. Only such a call asks this, so an expired value stays in the storage until then, or until an eviction.
   * Default: nothing expires
   */
  isExpired?: null | ((stat: Stat) => boolean)
  /** Gives the dates of the stats. Default: clockReal */
  clock?: null | IClock
}
