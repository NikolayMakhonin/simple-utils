import { describe, it, expect } from 'vitest'
import { Lazy, LazyWithId } from './lazy'
import { ManualPromise } from './promise/ManualPromise'

describe('Lazy', () => {
  it('base', async () => {
    let count = 0
    const lazy = new Lazy({ func: () => ++count })
    expect(lazy.run()).toBe(1)
    expect(lazy.run()).toBe(2)

    const lazyPersist = new Lazy({ func: () => ++count, persistValue: true })
    expect(lazyPersist.run()).toBe(3)
    expect(lazyPersist.run()).toBe(3)

    const lazyAsync = new Lazy({ func: async () => ++count })
    const result = lazyAsync.run()
    expect(lazyAsync.run()).toBe(result)
    expect(await result).toBe(4)
    expect(await lazyAsync.run()).toBe(5)
  })

  it('a value from set during a run stays after the run resolves', async () => {
    const end = new ManualPromise<number>()
    const lazy = new Lazy({ func: () => end.promise, persistValue: true })
    const result = lazy.run()
    lazy.set(2)
    end.resolve(1)
    expect(await result).toBe(1)
    expect(lazy.run()).toBe(2)
  })

  it('persistError', async () => {
    let count = 0
    const error = new Error('[test] error')
    function funcThrow(): number {
      count++
      throw error
    }
    function funcReject(): Promise<number> {
      count++
      return Promise.reject(error)
    }
    // Without persistError, the run after a failed one calls func again
    const lazyThrow = new Lazy({ func: funcThrow, persistValue: true })
    expect(() => lazyThrow.run()).toThrow(error)
    expect(() => lazyThrow.run()).toThrow(error)
    expect(count).toBe(2)
    const lazyReject = new Lazy({ func: funcReject, persistValue: true })
    await expect(lazyReject.run()).rejects.toBe(error)
    await expect(lazyReject.run()).rejects.toBe(error)
    expect(count).toBe(4)
    // With persistError, every later run fails with the kept error without calling func
    const lazyThrowKept = new Lazy({ func: funcThrow, persistError: true })
    expect(() => lazyThrowKept.run()).toThrow(error)
    expect(() => lazyThrowKept.run()).toThrow(error)
    expect(count).toBe(5)
    const lazyRejectKept = new Lazy({ func: funcReject, persistError: true })
    await expect(lazyRejectKept.run()).rejects.toBe(error)
    await expect(lazyRejectKept.run()).rejects.toBe(error)
    expect(count).toBe(6)
    // set() replaces a kept error
    const lazySet = new Lazy({
      func: funcThrow,
      persistValue: true,
      persistError: true,
    })
    expect(() => lazySet.run()).toThrow(error)
    lazySet.set(1)
    expect(lazySet.run()).toBe(1)
  })
})

describe('LazyWithId', () => {
  it('base', () => {
    let count = 0
    const lazy = new LazyWithId<string, string>({
      func: id => id + ++count,
      persistValue: true,
    })
    expect(lazy.run('a')).toBe('a1')
    expect(lazy.run('b')).toBe('b2')
    expect(lazy.run('a')).toBe('a1')
  })

  it('a value from set during a run stays after the run resolves', async () => {
    const end = new ManualPromise<number>()
    const lazy = new LazyWithId<string, number>({
      func: () => end.promise,
      persistValue: true,
    })
    const result = lazy.run('a')
    lazy.set('a', 2)
    end.resolve(1)
    expect(await result).toBe(1)
    expect(lazy.run('a')).toBe(2)
  })

  it('persistError', async () => {
    let count = 0
    const error = new Error('[test] error')
    function funcReject(): Promise<number> {
      count++
      return Promise.reject(error)
    }
    // Without persistError, the run after a failed one calls func again
    const lazy = new LazyWithId<string, number>({
      func: funcReject,
      persistValue: true,
    })
    await expect(lazy.run('a')).rejects.toBe(error)
    await expect(lazy.run('a')).rejects.toBe(error)
    expect(count).toBe(2)
    // With persistError, every later run of the id fails with the kept error without calling func
    const lazyKept = new LazyWithId<string, number>({
      func: funcReject,
      persistError: true,
    })
    await expect(lazyKept.run('a')).rejects.toBe(error)
    await expect(lazyKept.run('a')).rejects.toBe(error)
    expect(count).toBe(3)
    const lazyThrowKept = new LazyWithId<string, number>({
      func: () => {
        count++
        throw error
      },
      persistError: true,
    })
    expect(() => lazyThrowKept.run('a')).toThrow(error)
    expect(() => lazyThrowKept.run('a')).toThrow(error)
    expect(count).toBe(4)
  })
})
