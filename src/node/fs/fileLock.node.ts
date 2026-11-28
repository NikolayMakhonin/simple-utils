import { describe, it, expect } from 'vitest'
import * as path from 'path'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import { fileLock } from './fileLock'

describe('fileLock', () => {
  it('a relative and an absolute path of one file share the lock', async () => {
    const events: string[] = []
    let endFirst: () => void = null!
    const first = fileLock({
      filePath: 'file.txt',
      func: () =>
        new Promise<void>(resolve => {
          events.push('first start')
          endFirst = () => {
            events.push('first end')
            resolve()
          }
        }),
    })
    const second = fileLock({
      filePath: path.resolve('file.txt'),
      func: () => {
        events.push('second start')
      },
    })
    await waitMicrotasks()
    expect(events).toEqual(['first start'])
    endFirst()
    await Promise.all([first, second])
    expect(events).toEqual(['first start', 'first end', 'second start'])
  })
})
