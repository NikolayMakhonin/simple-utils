import { AbortError } from '@flemist/abort-controller-fast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { ClockMock } from 'src/common/time/clock'
import { Cache } from './Cache'
import type { CacheOptions } from './CacheOptions'
import { MemoryStorage } from './MemoryStorage'
import type { CacheStat, IStorage } from './types'

describe('Cache', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  type Value = number | null

  /** Creates a cache of numbers in memory. The size of a number is the number itself, and the size of an error is 10 */
  function createCache(options?: Partial<CacheOptions<string, Value>>) {
    const clock = new ClockMock()
    const storages = {
      value: new MemoryStorage<string, Value>(),
      error: new MemoryStorage<string, unknown>(),
      stat: new MemoryStorage<string, CacheStat>(),
    }
    const cache = new Cache<string, Value>({
      storages,
      clock,
      getSize: {
        value: value => value ?? 0,
        error: () => 10,
        stat: () => 0,
      },
      ...options,
    })
    return { cache, clock, storages }
  }

  function fail(error: unknown): () => never {
    return () => {
      throw error
    }
  }

  it('runs func once for each input, and gives its value to later calls', async () => {
    const { cache, clock, storages } = createCache()
    const date = clock.date.value()
    const func = vi.fn((input: string) => input.length)
    for (const input of ['a', 'bb', 'a', 'bb']) {
      expect(await cache.getOrCreate(input, func)).toBe(input.length)
    }
    expect(func.mock.calls).toEqual([['a'], ['bb']])
    expect(storages.value.getEntries()).toEqual(
      new Map([
        ['a', 1],
        ['bb', 2],
      ]),
    )
    expect(storages.error.getKeys()).toEqual([])
    expect(storages.stat.getEntries()).toEqual(
      new Map([
        ['a', { dateModified: date, dateUsed: date, size: 1 }],
        ['bb', { dateModified: date, dateUsed: date, size: 2 }],
      ]),
    )
  })

  it('throws an error of func again in later calls', async () => {
    const { cache, clock, storages } = createCache()
    const date = clock.date.value()
    const error = new Error('the failure of func')
    await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
    await expect(cache.getOrCreate('a', () => 1)).rejects.toBe(error)
    expect(storages.value.getKeys()).toEqual([])
    expect(storages.error.get('a')).toBe(error)
    expect(storages.stat.get('a')).toEqual({
      dateModified: date,
      dateUsed: date,
      size: 10,
      hasError: true,
    })
  })

  it.each([
    ['the library', new AbortError('the caller has aborted the call')],
    [
      'the platform',
      new DOMException('This operation was aborted', 'AbortError'),
    ],
  ])('does not keep an AbortError of %s', async (_, error) => {
    const { cache, storages } = createCache()
    await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
    expect(storages.error.getKeys()).toEqual([])
    expect(storages.stat.getKeys()).toEqual([])
    expect(await cache.getOrCreate('a', () => 1)).toBe(1)
  })

  it('without a storage for errors, keeps nothing after an error of func', async () => {
    const { value, stat } = createCache().storages
    const { cache } = createCache({
      storages: { value, stat },
      isExpired: () => true,
    })
    await cache.getOrCreate('a', () => 1)
    const error = new Error('the failure of func')
    await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
    expect(value.getKeys()).toEqual([])
    expect(stat.getKeys()).toEqual([])
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
  })

  it('runs func again for a kept error if the cache has no storage for errors any more', async () => {
    const { cache: cacheOld, storages } = createCache()
    const error = new Error('the failure of func')
    await expect(cacheOld.getOrCreate('a', fail(error))).rejects.toBe(error)
    const { value, stat } = storages
    const { cache } = createCache({ storages: { value, stat } })
    expect(await cache.getOrCreate('a', () => 1)).toBe(1)
  })

  it('a hit reads only the storage of its value or error, and changes only the date of use', async () => {
    const { cache, clock, storages } = createCache()
    const date = clock.date.value()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    const valueGet = vi.spyOn(storages.value, 'get')
    const errorGet = vi.spyOn(storages.error, 'get')
    clock.date.setValue(date + 5)

    expect(await cache.getOrCreate('a', () => 2)).toBe(1)
    expect(valueGet).toHaveBeenCalledTimes(1)
    expect(errorGet).not.toHaveBeenCalled()
    await expect(cache.getOrCreate('b', () => 2)).rejects.toBe(error)
    expect(valueGet).toHaveBeenCalledTimes(1)
    expect(errorGet).toHaveBeenCalledTimes(1)
    const dates = { dateModified: date, dateUsed: date + 5 }
    expect(storages.stat.getEntries()).toEqual(
      new Map([
        ['a', { ...dates, size: 1 }],
        ['b', { ...dates, size: 10, hasError: true }],
      ]),
    )
  })

  it('to keep a new value, deletes only an old error', async () => {
    const { cache, storages } = createCache()
    const valueDelete = vi.spyOn(storages.value, 'delete')
    const errorDelete = vi.spyOn(storages.error, 'delete')
    const statDelete = vi.spyOn(storages.stat, 'delete')
    await cache.getOrCreate('a', () => 1)
    expect(valueDelete).not.toHaveBeenCalled()
    expect(errorDelete).toHaveBeenCalledTimes(1)
    expect(statDelete).not.toHaveBeenCalled()
  })

  it('a failed read of the stat fails the call before func runs, and the next call reads it again', async () => {
    const { cache, storages } = createCache()
    const error = new Error('stat read error')
    vi.spyOn(storages.stat, 'get').mockImplementationOnce(() => {
      throw error
    })
    const func = vi.fn(() => 1)
    await expect(cache.getOrCreate('a', func)).rejects.toBe(error)
    expect(func).not.toHaveBeenCalled()
    expect(await cache.getOrCreate('a', func)).toBe(1)
  })

  it('without totalSize, never reads the stats of all keys', async () => {
    const { cache, storages } = createCache()
    const getEntries = vi.spyOn(storages.stat, 'getEntries')
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await cache.getOrCreate('a', () => 2)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    await cache.delete('a')
    await cache.clear()
    expect(getEntries).not.toHaveBeenCalled()
  })

  it('gives the value of func also if it cannot be stored', async () => {
    const { cache, storages } = createCache()
    const errorStorage = new Error('the failure of the storage')
    vi.spyOn(storages.value, 'set').mockImplementationOnce(() => {
      throw errorStorage
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    expect(await cache.getOrCreate('a', () => 1)).toBe(1)
    expect(consoleWarn.mock.calls).toEqual([
      ['[Cache] storing the value of func failed for key', 'a', errorStorage],
    ])
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
  })

  it('throws an error of func also if it cannot be stored', async () => {
    const { cache, storages } = createCache()
    const errorStorage = new Error('the failure of the storage')
    vi.spyOn(storages.error, 'set').mockImplementation(() => {
      throw errorStorage
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const error = new Error('the failure of func')
    await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
    expect(consoleWarn.mock.calls).toEqual([
      ['[Cache] storing the error of func failed for key', 'a', errorStorage],
    ])
  })

  it('gives the value of func also if its key has no text, and the cache fails to keep it', async () => {
    const { cache } = createCache({
      converterInput: () => Object.create(null) as string,
      totalSize: [0, 1],
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
    expect(consoleWarn).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['at once', <T>(o: T) => o],
    ['by a promise', <T>(o: T) => Promise.resolve(o)],
  ])('the storages hold what the converters give %s', async (_, give) => {
    function createConverterJson<T>() {
      return {
        to: (o: T) => give(JSON.stringify(o)),
        from: (stored: string) => give(JSON.parse(stored) as T),
      }
    }
    const storages = {
      value: new MemoryStorage<string, string>(),
      error: new MemoryStorage<string, string>(),
      stat: new MemoryStorage<string, string>(),
    }
    const cache = new Cache({
      storages,
      converterInput: (input: number) => give(`key ${input}`),
      converterValue: createConverterJson<number[]>(),
      converterError: createConverterJson<string>(),
      converterStat: createConverterJson<CacheStat>(),
      getSize: {
        value: stored => stored.length,
        error: stored => stored.length + 100,
        stat: () => 1000,
      },
    })
    const func = vi.fn((input: number) => [input])
    expect(await cache.getOrCreate(1, func)).toEqual([1])
    expect(await cache.getOrCreate(1, func)).toEqual([1])
    expect(func.mock.calls).toEqual([[1]])
    await expect(cache.getOrCreate(2, fail('failure'))).rejects.toBe('failure')
    await expect(cache.getOrCreate(2, func)).rejects.toBe('failure')

    expect(storages.value.getEntries()).toEqual(new Map([['key 1', '[1]']]))
    expect(storages.error.getEntries()).toEqual(
      new Map([['key 2', '"failure"']]),
    )
    const sizes = ['key 1', 'key 2'].map(
      key => (JSON.parse(storages.stat.get(key)!) as CacheStat).size,
    )
    expect(sizes).toEqual([1003, 1109])
  })

  it('keeps null like any other value', async () => {
    const { cache } = createCache()
    const func = vi.fn(() => null)
    expect(await cache.getOrCreate('a', func)).toBeNull()
    expect(await cache.getOrCreate('a', func)).toBeNull()
    expect(func).toHaveBeenCalledTimes(1)
  })

  it('runs func again if a storage has lost the value or the error', async () => {
    const { cache, storages } = createCache()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    storages.value.delete('a')
    storages.error.delete('b')
    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
    expect(await cache.getOrCreate('b', () => 3)).toBe(3)
  })

  it('waits for a storage that gives the value by a promise', async () => {
    const { value, stat } = createCache().storages
    const valueAsync: IStorage<string, Value> = {
      set: (key, o) => {
        value.set(key, o)
      },
      get: key => Promise.resolve(value.get(key)),
      delete: key => {
        value.delete(key)
      },
      getKeys: () => value.getKeys(),
    }
    const { cache } = createCache({ storages: { value: valueAsync, stat } })
    expect(await cache.getOrCreate('a', () => 1)).toBe(1)
    expect(await cache.getOrCreate('a', () => 2)).toBe(1)
    value.delete('a')
    expect(await cache.getOrCreate('a', () => 3)).toBe(3)
  })

  it('runs func again if a converter cannot read the stored value or error, and gives a warning', async () => {
    const DAMAGED = -1
    const errorRead = new Error('the stored data is damaged')
    const converter = {
      to: <T>(o: T): T => o,
      from<T>(stored: T): T {
        if (stored === DAMAGED) {
          throw errorRead
        }
        return stored
      },
    }
    const { cache, storages } = createCache({
      converterValue: converter,
      converterError: converter,
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    storages.value.set('a', DAMAGED)
    storages.error.set('b', DAMAGED)

    expect(await cache.getOrCreate('a', () => 2)).toBe(2)
    expect(await cache.getOrCreate('b', () => 3)).toBe(3)
    const message = '[Cache] converter.from failed for the stored'
    expect(consoleWarn.mock.calls).toEqual([
      [`${message} value of key`, 'a', errorRead],
      [`${message} error of key`, 'b', errorRead],
    ])
    // The new values are kept
    expect(await cache.getOrCreate('a', () => 4)).toBe(2)
    expect(await cache.getOrCreate('b', () => 4)).toBe(3)
  })

  it('a stat that its converter cannot read costs its key one more run of func, and the other keys nothing', async () => {
    const errorRead = new Error('the stored stat is damaged')
    const { cache, storages } = createCache({
      totalSize: [0, 100],
      converterStat: {
        to: stat => stat,
        from(stat) {
          if (stat.size < 0) {
            throw errorRead
          }
          return stat
        },
      },
    })
    storages.value.set('a', 1)
    storages.stat.set('a', { dateModified: 0, dateUsed: 0, size: -1 })
    storages.value.set('b', 2)
    storages.stat.set('b', { dateModified: 0, dateUsed: 0, size: 2 })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()

    // This call reads all stats
    expect(await cache.getOrCreate('c', () => 3)).toBe(3)
    expect(await cache.getOrCreate('b', () => 4)).toBe(2)
    expect(await cache.getOrCreate('a', () => 5)).toBe(5)
    expect(consoleWarn.mock.calls).toEqual([
      [
        '[Cache] converter.from failed for the stored stats of 1 keys, first for key',
        'a',
        errorRead,
      ],
      [
        '[Cache] converter.from failed for the stored stat of key',
        'a',
        errorRead,
      ],
    ])
    expect(await cache.getOrCreate('a', () => 6)).toBe(5)
  })

  it('an expired value or error gives way to the next result of func', async () => {
    let dateValid = 0
    const { cache, clock, storages } = createCache({
      isExpired: stat => stat.dateModified < dateValid,
    })
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    dateValid = clock.date.value() + 1
    clock.date.setValue(dateValid)

    await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
    expect(await cache.getOrCreate('b', () => 2)).toBe(2)
    expect(storages.value.getEntries()).toEqual(new Map([['b', 2]]))
    expect(storages.error.getEntries()).toEqual(new Map([['a', error]]))
    // The new ones are not expired
    await expect(cache.getOrCreate('a', () => 3)).rejects.toBe(error)
    expect(await cache.getOrCreate('b', () => 3)).toBe(2)
  })

  describe('totalSize', () => {
    /** Adds the values, which are their own sizes, one after another, and each a millisecond after the one before it */
    async function add(
      { cache, clock }: ReturnType<typeof createCache>,
      values: Record<string, number>,
    ): Promise<void> {
      for (const [key, value] of Object.entries(values)) {
        clock.date.setValue(clock.date.value() + 1)
        await cache.getOrCreate(key, () => value)
      }
    }

    it('evicts the least recently used values and errors', async () => {
      const test = createCache({ totalSize: [20, 40] })
      const { cache, storages } = test
      const error = new Error('the failure of func')
      await add(test, { a: 10 })
      await expect(cache.getOrCreate('error', fail(error))).rejects.toBe(error)
      await add(test, { b: 10, c: 10 })
      // The sum is exactly 40, so nothing is evicted
      expect(storages.stat.getKeys()).toEqual(['a', 'error', 'b', 'c'])
      expect(await cache.getOrCreate('a', () => 0)).toBe(10)

      // The sum is 41. Without the error and b, it is 21, and without c too, it would be 11
      await add(test, { d: 1 })
      expect(storages.value.getKeys()).toEqual(['a', 'c', 'd'])
      expect(storages.error.getKeys()).toEqual([])
      expect(storages.stat.getKeys()).toEqual(['a', 'c', 'd'])
    })

    it('skips a value whose removal would not leave more than totalSize[0], and goes on with the next ones', async () => {
      const test = createCache({ totalSize: [10, 30] })
      await add(test, { a: 1, b: 20, c: 3, d: 6 })
      // The sum is 31, and without a, it is 30. Without b, it would be 10. Without c and d, it is 21
      await add(test, { e: 1 })
      expect(test.storages.value.getKeys()).toEqual(['b', 'e'])
    })

    it('evicts also below totalSize[0] if a new value needs the room', async () => {
      const test = createCache({ totalSize: [10, 15] })
      await add(test, { a: 11, b: 9 })
      expect(test.storages.value.getKeys()).toEqual(['b'])
    })

    it('counts a value or an error that replaces another one only with its new size, and does not evict it', async () => {
      const test = createCache({ totalSize: [0, 25], isExpired: () => true })
      const { cache, storages } = test
      await add(test, { a: 15, b: 5 })
      await cache.getOrCreate('a', () => 20)
      expect(storages.stat.getKeys()).toEqual(['a', 'b'])
      // Now the sum is 26. The value of a is the least recently used one, but the new value replaces it
      await cache.getOrCreate('a', () => 21)
      expect(storages.stat.getKeys()).toEqual(['a'])

      await add(test, { c: 4 })
      const error = new Error('the failure of func')
      await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
      expect(storages.stat.getKeys()).toEqual(['a', 'c'])
    })

    it('does not evict a key for which a call is running', async () => {
      let isExpired = true
      const test = createCache({
        totalSize: [0, 20],
        isExpired: () => isExpired,
      })
      await add(test, { a: 10, b: 10 })
      const result = new ManualPromise<number>()
      const call = test.cache.getOrCreate('a', () => result.promise)
      await waitMicrotasks()
      isExpired = false

      // Without b, the sum is 25, but the only other key is in use
      await add(test, { c: 15 })
      expect(test.storages.value.getKeys()).toEqual(['a', 'c'])
      result.resolve(3)
      expect(await call).toBe(3)
    })

    it('a call for a key that is being evicted waits for the end of the eviction', async () => {
      const { value, stat } = createCache().storages
      const deletion = new ManualPromise<void>()
      const valueSlow: IStorage<string, Value> = {
        set: (key, o) => {
          value.set(key, o)
        },
        get: key => value.get(key),
        async delete(key) {
          await deletion.promise
          value.delete(key)
        },
        getKeys: () => value.getKeys(),
      }
      const { cache } = createCache({
        totalSize: [0, 10],
        storages: { value: valueSlow, stat },
      })
      await cache.getOrCreate('a', () => 10)
      const addition = cache.getOrCreate('b', () => 9)
      await waitMicrotasks()
      const call = cache.getOrCreate('a', () => 1)
      await waitMicrotasks()
      deletion.resolve()
      expect(await Promise.all([addition, call])).toEqual([9, 1])
      expect(value.getEntries()).toEqual(
        new Map([
          ['b', 9],
          ['a', 1],
        ]),
      )
      expect(stat.getKeys()).toEqual(['b', 'a'])
    })

    it('several additions at the same time evict only once', async () => {
      const { cache, storages } = createCache({ totalSize: [5, 10] })
      async function addMany(name: string, count: number): Promise<void> {
        await Promise.all(
          Array.from({ length: count }, (_, i) =>
            cache.getOrCreate(`${name} ${i}`, () => 1),
          ),
        )
      }
      await addMany('old', 10)
      await addMany('new', 3)
      expect(storages.value.getKeys()).toEqual([
        ...['old 5', 'old 6', 'old 7', 'old 8', 'old 9'],
        ...['new 0', 'new 1', 'new 2'],
      ])
    })

    it('gives a value whose size is not from 0 to totalSize[1], and does not keep it', async () => {
      const { cache, storages } = createCache({ totalSize: [0, 10] })
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
      for (const size of [NaN, -1, 11]) {
        expect(await cache.getOrCreate('a', () => size)).toBe(size)
        expect(consoleWarn).toHaveBeenLastCalledWith(
          '[Cache] storing the value of func failed for key',
          'a',
          new Error(
            `[Cache] size (${size}) of a value or an error should be from 0 to totalSize[1] (10)`,
          ),
        )
      }
      expect(consoleWarn).toHaveBeenCalledTimes(3)
      expect(storages.value.getKeys()).toEqual([])
      expect(storages.stat.getKeys()).toEqual([])
      expect(await cache.getOrCreate('a', () => 10)).toBe(10)
      expect(await cache.getOrCreate('b', () => 0)).toBe(0)
      expect(storages.value.getKeys()).toEqual(['a', 'b'])
    })

    it('throws an error of func that is larger than totalSize[1], and does not keep it', async () => {
      const { cache } = createCache({ totalSize: [0, 9] })
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
      const error = new Error('the failure of func')
      await expect(cache.getOrCreate('a', fail(error))).rejects.toBe(error)
      expect(consoleWarn).toHaveBeenCalledTimes(1)
      expect(await cache.getOrCreate('a', () => 1)).toBe(1)
    })

    it('gives a new value also if an eviction for it fails, and the next addition evicts again', async () => {
      const test = createCache({ totalSize: [0, 10] })
      const { cache, storages } = test
      await add(test, { a: 10 })
      const errorStorage = new Error('the failure of the storage')
      vi.spyOn(storages.value, 'delete').mockImplementationOnce(() => {
        throw errorStorage
      })
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
      expect(await cache.getOrCreate('b', () => 10)).toBe(10)
      expect(consoleWarn.mock.calls).toEqual([
        ['[Cache] storing the value of func failed for key', 'b', errorStorage],
      ])
      expect(storages.value.getKeys()).toEqual(['a'])
      expect(storages.stat.getKeys()).toEqual(['a'])
      await add(test, { b: 10 })
      expect(storages.value.getKeys()).toEqual(['b'])
      expect(storages.stat.getKeys()).toEqual(['b'])
    })

    it('reads the stats of all keys only for a call that has no kept value to give, and counts them', async () => {
      const { cache: cacheOld, storages } = createCache()
      await cacheOld.getOrCreate('a', () => 1)
      const { cache } = createCache({ storages, totalSize: [0, 2] })
      const getEntries = vi.spyOn(storages.stat, 'getEntries')
      expect(await cache.getOrCreate('a', () => 9)).toBe(1)
      expect(getEntries).not.toHaveBeenCalled()
      // With the value that was kept before, the sum is 3
      expect(await cache.getOrCreate('b', () => 2)).toBe(2)
      expect(getEntries).toHaveBeenCalledTimes(1)
      expect(storages.value.getKeys()).toEqual(['b'])
    })

    it('a failed read of all stats fails the call before func runs, and the next call reads them again', async () => {
      const { cache, storages } = createCache({ totalSize: [0, 10] })
      const error = new Error('stat read error')
      vi.spyOn(storages.stat, 'getEntries').mockRejectedValueOnce(error)
      const func = vi.fn(() => 1)
      await expect(cache.getOrCreate('a', func)).rejects.toBe(error)
      expect(func).not.toHaveBeenCalled()
      expect(await cache.getOrCreate('a', func)).toBe(1)
    })
  })

  it('gives a kept value or error also if its date of use cannot be stored', async () => {
    const { cache, storages } = createCache()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    const errorStorage = new Error('the failure of the storage')
    vi.spyOn(storages.stat, 'set').mockImplementation(() => {
      throw errorStorage
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    expect(await cache.getOrCreate('a', () => 2)).toBe(1)
    await expect(cache.getOrCreate('b', () => 2)).rejects.toBe(error)
    const message = '[Cache] storing the date of use failed for key'
    expect(consoleWarn.mock.calls).toEqual([
      [message, 'a', errorStorage],
      [message, 'b', errorStorage],
    ])
  })

  it('calls with the same key run one after another, and calls with other keys do not wait for them', async () => {
    const { cache } = createCache({
      converterInput: input => input.toLowerCase(),
    })
    const result = new ManualPromise<number>()
    const funcSecond = vi.fn(() => 2)
    const calls = [
      cache.getOrCreate('a', () => result.promise),
      cache.getOrCreate('A', funcSecond),
      cache.delete('A'),
      cache.getOrCreate('a', () => 3),
    ]
    expect(await cache.getOrCreate('b', () => 4)).toBe(4)
    result.resolve(1)
    expect(await Promise.all(calls)).toEqual([1, 1, undefined, 3])
    expect(funcSecond).not.toHaveBeenCalled()
  })

  it('delete removes the value or the error of an input, and its stat', async () => {
    const { cache, storages } = createCache()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    await cache.getOrCreate('c', () => 2)
    await cache.delete('a')
    await cache.delete('b')
    await cache.delete('absent')
    expect(storages.value.getKeys()).toEqual(['c'])
    expect(storages.error.getKeys()).toEqual([])
    expect(storages.stat.getKeys()).toEqual(['c'])
    expect(await cache.getOrCreate('a', () => 3)).toBe(3)
  })

  it('clear removes all values and errors, also those without a stat', async () => {
    const { cache, storages } = createCache()
    const error = new Error('the failure of func')
    await cache.getOrCreate('a', () => 1)
    await expect(cache.getOrCreate('b', fail(error))).rejects.toBe(error)
    storages.value.set('c', 2)
    storages.error.set('d', error)
    const result = new ManualPromise<number>()
    const call = cache.getOrCreate('running', () => result.promise)
    await cache.clear()
    for (const storage of Object.values(storages)) {
      expect(storage.getKeys()).toEqual([])
    }
    result.resolve(3)
    await call
    expect(storages.value.getKeys()).toEqual(['running'])
  })

  it('clear works without a storage for errors', async () => {
    const { value, stat } = createCache().storages
    const { cache } = createCache({ storages: { value, stat } })
    await cache.getOrCreate('a', () => 1)
    await cache.clear()
    expect(value.getKeys()).toEqual([])
    expect(stat.getKeys()).toEqual([])
  })

  it('the constructor throws for a totalSize that is no range of sizes', () => {
    const ranges: [number, number][] = [
      [10, 5],
      [-1, 5],
      [0, NaN],
      [NaN, 5],
    ]
    for (const totalSize of ranges) {
      expect(() => createCache({ totalSize })).toThrow(
        `[Cache] totalSize [${totalSize[0]}, ${totalSize[1]}] should be [min, max] with 0 <= min <= max`,
      )
    }
    createCache({ totalSize: [0, 0] })
  })
})
