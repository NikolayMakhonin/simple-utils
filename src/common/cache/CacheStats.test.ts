import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { delay } from 'src/common/async/wait/delay'
import type { ConverterAsync } from 'src/common/converter'
import { CacheStats } from './CacheStats'
import { MemoryStorage } from './MemoryStorage'
import type { CacheStat, IStorageDb } from './types'

describe('CacheStats', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  type Entries = [key: string, stat: CacheStat][]

  function createStat(size: number): CacheStat {
    return { dateModified: 1, dateUsed: 2, size }
  }

  async function test<StatStored>(
    stats: CacheStats<string, CacheStat, StatStored>,
    entries: Entries,
  ) {
    expect(await stats.getEntries()).toEqual(new Map(entries))
    expect(await stats.getTotalSize()).toBe(
      entries.reduce((sum, [, stat]) => sum + stat.size, 0),
    )
    for (const [key, stat] of entries) {
      expect(await stats.get(key)).toEqual(stat)
    }
    expect(await stats.get('absent')).toBeNull()
  }

  it('base', async () => {
    const storage = new MemoryStorage<string, CacheStat>()
    const stats = new CacheStats({ storage })
    async function testWithStorage(entries: Entries) {
      await test(stats, entries)
      expect(storage.getEntries()).toEqual(new Map(entries))
    }

    await testWithStorage([])
    await stats.set('a', createStat(3))
    await stats.set('b', createStat(5))
    await testWithStorage([
      ['a', createStat(3)],
      ['b', createStat(5)],
    ])
    await stats.set('a', createStat(1))
    await testWithStorage([
      ['a', createStat(1)],
      ['b', createStat(5)],
    ])
    await stats.set('absent', null)
    await stats.set('a', null)
    await testWithStorage([['b', createStat(5)]])
    await stats.set('b', undefined)
    await testWithStorage([])
  })

  it('get and set read no other stat, and getTotalSize and getEntries read all stats once', async () => {
    const storage = new MemoryStorage<string, CacheStat>()
    storage.set('a', createStat(3))
    storage.set('b', createStat(4))
    const storageGet = vi.spyOn(storage, 'get')
    const getEntries = vi.spyOn(storage, 'getEntries')
    const stats = new CacheStats({ storage })

    expect(await stats.get('a')).toEqual(createStat(3))
    expect(await stats.get('absent')).toBeNull()
    await stats.set('c', createStat(5))
    // The stat that set has stored comes from memory
    expect(await stats.get('c')).toEqual(createStat(5))
    expect(storageGet.mock.calls).toEqual([['a'], ['absent']])
    expect(getEntries).not.toHaveBeenCalled()

    const entries: Entries = [
      ['a', createStat(3)],
      ['b', createStat(4)],
      ['c', createStat(5)],
    ]
    expect(
      await Promise.all([
        stats.getTotalSize(),
        stats.getEntries(),
        stats.getTotalSize(),
      ]),
    ).toEqual([12, new Map(entries), 12])
    await test(stats, entries)
    expect(getEntries).toHaveBeenCalledTimes(1)
    // After the read of all stats, only a key that is not among them asks the storage
    expect(storageGet.mock.calls).toEqual([['a'], ['absent'], ['absent']])
    // So get finds a stat that other code adds later, while the sum stays that of the stats that were read
    storage.set('d', createStat(6))
    expect(await stats.get('d')).toEqual(createStat(6))
    expect(await stats.getTotalSize()).toBe(12)
  })

  it('the storage keeps the stats in the form that the converter gives', async () => {
    async function testConverter(converter: ConverterAsync<CacheStat, string>) {
      const storage = new MemoryStorage<string, string>()
      storage.set('a', JSON.stringify(createStat(3)))
      storage.set('b', JSON.stringify(createStat(4)))
      const stats = new CacheStats({ storage, converter })
      // A stat that is read alone goes through the converter too
      expect(await stats.get('a')).toEqual(createStat(3))
      await stats.set('b', createStat(5))
      await test(stats, [
        ['a', createStat(3)],
        ['b', createStat(5)],
      ])
      expect(storage.get('b')).toBe(JSON.stringify(createStat(5)))
    }

    await testConverter({
      to: stat => JSON.stringify(stat),
      from: text => JSON.parse(text) as CacheStat,
    })
    await testConverter({
      to: async stat => {
        await delay(1)
        return JSON.stringify(stat)
      },
      from: async text => {
        await delay(1)
        return JSON.parse(text) as CacheStat
      },
    })
  })

  it('the last of several calls of set at the same time counts', async () => {
    const stats = new CacheStats({
      storage: new MemoryStorage<string, CacheStat>(),
    })
    await Promise.all([
      stats.set('a', createStat(3)),
      stats.set('b', createStat(4)),
      stats.set('a', createStat(5)),
    ])
    await test(stats, [
      ['a', createStat(5)],
      ['b', createStat(4)],
    ])
  })

  it.each([
    ['throws', (text: string) => JSON.parse(text) as CacheStat],
    [
      'rejects',
      (text: string) =>
        Promise.resolve(text).then(o => JSON.parse(o) as CacheStat),
    ],
  ])('a stat for which the converter %s counts as absent', async (_, from) => {
    const storage = new MemoryStorage<string, string>()
    storage.set('a', 'damaged')
    storage.set('b', JSON.stringify(createStat(3)))
    storage.set('c', 'damaged too')
    const stats = new CacheStats({
      storage,
      converter: { to: (stat: CacheStat) => JSON.stringify(stat), from },
    })
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    const error = expect.any(SyntaxError) as unknown

    expect(await stats.get('c')).toBeNull()
    expect(consoleWarn.mock.calls).toEqual([
      ['[Cache] converter.from failed for the stored stat of key', 'c', error],
    ])
    consoleWarn.mockClear()

    await test(stats, [['b', createStat(3)]])
    expect(consoleWarn.mock.calls).toEqual([
      [
        '[Cache] converter.from failed for the stored stats of 2 keys, first for key',
        'a',
        error,
      ],
    ])

    await stats.set('a', createStat(4))
    await test(stats, [
      ['b', createStat(3)],
      ['a', createStat(4)],
    ])
  })

  /** A storage with the stat of the key a. The first call of its method throws, and the second one rejects */
  function createStorageFailing(method: 'get' | 'getEntries') {
    const memory = new MemoryStorage<string, CacheStat>()
    memory.set('a', createStat(3))
    const storage: IStorageDb<string, CacheStat> = memory
    const errorThrown = new Error('thrown by the storage')
    const errorRejected = new Error('rejected by the storage')
    vi.spyOn(storage, method)
      .mockImplementationOnce(() => {
        throw errorThrown
      })
      .mockRejectedValueOnce(errorRejected)
    return { storage, errors: [errorThrown, errorRejected] }
  }

  it('after a failed read of all stats, the next call reads them again', async () => {
    const { storage, errors } = createStorageFailing('getEntries')
    const stats = new CacheStats({ storage })
    for (const error of errors) {
      const calls = [stats.getTotalSize(), stats.getEntries()]
      await expect(Promise.allSettled(calls)).resolves.toEqual([
        { status: 'rejected', reason: error },
        { status: 'rejected', reason: error },
      ])
    }
    await test(stats, [['a', createStat(3)]])
  })

  it('after a failed read of one stat, the next call reads it again', async () => {
    const { storage, errors } = createStorageFailing('get')
    const stats = new CacheStats({ storage })
    for (const error of errors) {
      await expect(stats.get('a')).rejects.toBe(error)
    }
    expect(await stats.get('a')).toEqual(createStat(3))
  })

  it('a stat that set changes during the read of all stats stays as set has left it', async () => {
    const memory = new MemoryStorage<string, CacheStat>()
    memory.set('a', createStat(3))
    memory.set('b', createStat(4))
    memory.set('c', createStat(5))
    const storage: IStorageDb<string, CacheStat> = memory
    // The read gives the stats as they were at its start
    const entriesAtStart = memory.getEntries()
    const read = new ManualPromise<Map<string, CacheStat>>()
    vi.spyOn(storage, 'getEntries').mockReturnValueOnce(read.promise)
    const stats = new CacheStats({ storage })
    const totalSize = stats.getTotalSize()
    await stats.set('a', null)
    await stats.set('b', createStat(1))
    await stats.set('d', createStat(7))
    read.resolve(entriesAtStart)
    expect(await totalSize).toBe(13)
    await test(stats, [
      ['b', createStat(1)],
      ['c', createStat(5)],
      ['d', createStat(7)],
    ])
  })

  it('a removal whose write ends after the read of all stats counts too', async () => {
    const memory = new MemoryStorage<string, CacheStat>()
    memory.set('a', createStat(3))
    memory.set('b', createStat(4))
    const storage: IStorageDb<string, CacheStat> = memory
    const removed = new ManualPromise()
    vi.spyOn(storage, 'delete').mockReturnValueOnce(removed.promise)
    const stats = new CacheStats({ storage })
    const removal = stats.set('a', null)
    // The read of all stats still gets the stat of a
    expect(await stats.getTotalSize()).toBe(7)
    removed.resolve()
    await removal
    await test(stats, [['b', createStat(4)]])
  })

  it('a failed write to the storage leaves the stats as they are', async () => {
    const storage = new MemoryStorage<string, CacheStat>()
    storage.set('a', createStat(3))
    const error = new Error('storage')
    vi.spyOn(storage, 'set').mockImplementationOnce(() => {
      throw error
    })
    vi.spyOn(storage, 'delete').mockImplementationOnce(() => {
      throw error
    })
    const stats = new CacheStats({ storage })
    await expect(stats.set('a', createStat(5))).rejects.toBe(error)
    await expect(stats.set('a', null)).rejects.toBe(error)
    await test(stats, [['a', createStat(3)]])
  })
})
