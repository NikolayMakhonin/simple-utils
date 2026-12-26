import { describe, expect, it } from 'vitest'
import * as path from 'path'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { fileLock } from './fileLock'
import { poolFs } from './poolFs'

describe('fileLock', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./fileLock.ts', import.meta.url),
        new URL('./poolFs.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(347)
  })

  it('a relative and an absolute path of one file share the lock', async () => {
    const events: string[] = []
    const firstEnd = new ManualPromise()
    const calls = [
      fileLock({
        filePath: 'file.txt',
        func: async () => {
          events.push('first start')
          await firstEnd.promise
          events.push('first end')
        },
      }),
      fileLock({
        filePath: path.resolve('file.txt'),
        func: () => {
          events.push('second start')
        },
      }),
    ]
    await waitMicrotasks()
    expect(events).toEqual(['first start'])
    firstEnd.resolve()
    await Promise.all(calls)
    expect(events).toEqual(['first start', 'first end', 'second start'])
  })

  it('functions that wait for a slot of poolFs do not block each other', async () => {
    const calls = Array.from({ length: poolFs.heldCountMax }, (_, i) =>
      fileLock({
        filePath: `file${i}.txt`,
        func: async () => {
          // All functions run before the first of them asks for a slot
          await waitMicrotasks()
          return poolRunWait({ pool: poolFs, count: 1, func: () => i })
        },
      }),
    )
    await expect(Promise.all(calls)).resolves.toEqual([...calls.keys()])
  })

  it('gives the result or the error of func, and an error does not stop the next call', async () => {
    const filePath = 'file.txt'
    const calls = [
      fileLock({
        filePath,
        func: () => {
          throw new Error('func')
        },
      }),
      fileLock({ filePath, func: () => 1 }),
      fileLock({ filePath, func: () => Promise.resolve(2) }),
    ]
    await expect(calls[0]).rejects.toThrow('func')
    await expect(calls[1]).resolves.toBe(1)
    await expect(calls[2]).resolves.toBe(2)
  })

  it('functions for different files run at the same time, as many as poolFs has slots', async () => {
    let runningCount = 0
    let runningCountMax = 0
    const calls = Array.from({ length: 3 * poolFs.heldCountMax }, (_, i) =>
      fileLock({
        filePath: `file${i}.txt`,
        func: async () => {
          runningCount++
          runningCountMax = Math.max(runningCountMax, runningCount)
          await waitMicrotasks()
          runningCount--
        },
      }),
    )
    await Promise.all(calls)
    expect(runningCountMax).toBe(poolFs.heldCountMax)
  })
})
