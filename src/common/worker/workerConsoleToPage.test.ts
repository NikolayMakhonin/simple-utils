import { afterEach, describe, expect, it, vi } from 'vitest'
import { consoleIntercept } from 'src/common/debug/console/consoleIntercept'
import {
  ConsoleMethod,
  type ConsoleMethods,
  consoleReplace,
} from 'src/common/debug/console/consoleReplace'
import { workerConsoleToPage } from './workerConsoleToPage'

// The methods of the Console Standard, listed apart from the code under test, so that a method that the code puts on the
// wrong side fails the test
const METHODS_SENT = [
  'log',
  'info',
  'debug',
  'warn',
  'error',
  'assert',
  'dir',
  'dirxml',
  'table',
] as const
const METHODS_KEPT = [
  'trace',
  'group',
  'groupCollapsed',
  'groupEnd',
  'time',
  'timeEnd',
  'timeLog',
  'count',
  'countReset',
  'clear',
] as const

// The test with a real web worker is in workerConsoleToPage.browser.ts
describe('workerConsoleToPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /**
   * Calls func in a thread that looks like a dedicated web worker, while workerConsoleToPage runs. The argument of func
   * ends the sending. Gives the messages that the thread has posted, and the calls that have reached its own console
   */
  function run(func: (console: ConsoleMethods, restore: () => void) => void) {
    const scope = new WorkerScopeStub()
    vi.stubGlobal('DedicatedWorkerGlobalScope', WorkerScopeStub)
    vi.stubGlobal('self', scope)
    const printed: unknown[][] = []
    // Stands in place of the original console, so that the test prints nothing
    const restoreBase = consoleReplace((_console, level, args: unknown[]) => {
      printed.push([level, ...args])
    })
    const restore = workerConsoleToPage()
    try {
      func(console, restore)
    } finally {
      restore()
      restoreBase()
    }
    return { posted: scope.posted, printed }
  }

  it('sends each call of a method that only prints its arguments, and the console of the worker does not get it', () => {
    const { posted, printed } = run(console => {
      METHODS_SENT.forEach(method => {
        console[method]('a', 1)
      })
    })
    expect(posted).toEqual(
      METHODS_SENT.map(level => ({ type: 'console', level, args: ['a', 1] })),
    )
    expect(printed).toEqual([])
  })

  it('passes a call of every other method on to the console of the worker, and sends nothing for it', () => {
    const { posted, printed } = run(console => {
      METHODS_KEPT.forEach(method => {
        console[method]('a', 1)
      })
    })
    expect(posted).toEqual([])
    expect(printed).toEqual(METHODS_KEPT.map(method => [method, 'a', 1]))
    expect(new Set([...METHODS_SENT, ...METHODS_KEPT])).toEqual(
      new Set(Object.values(ConsoleMethod)),
    )
  })

  it('an object, a function, and a symbol arrive as their texts, of a large object only a part, and every other argument as it is', () => {
    class Item {
      a = 1
    }
    function func() {}
    const items = Array.from({ length: 11 }, (_, i) => i)
    const deep = { a: { a: { a: { a: { a: { a: 1 } } } } } }
    const { posted } = run(console => {
      console.assert(false, '', 'a', 0, 1, 1n, true, null, undefined)
      console.log({ b: 1 }, items, deep, Symbol('c'), func, new Item())
      console.log(new Error('d'))
    })
    expect(posted).toEqual([
      {
        type: 'console',
        level: 'assert',
        args: [false, '', 'a', 0, 1, 1n, true, null, undefined],
      },
      {
        type: 'console',
        level: 'log',
        args: [
          '{b: 1}',
          '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...]',
          '{a: {a: {a: {a: {a: Object}}}}}',
          'Symbol(c)',
          'function func',
          'Item {a: 1}',
        ],
      },
      {
        type: 'console',
        level: 'log',
        args: [expect.stringContaining('Error: d')],
      },
    ])
  })

  it('the returned function ends the sending', () => {
    const { posted, printed } = run((console, restore) => {
      console.log('a')
      restore()
      console.log('b')
    })
    expect(posted).toEqual([{ type: 'console', level: 'log', args: ['a'] }])
    expect(printed).toEqual([['log', 'b']])
  })

  it('with a consoleIntercept that starts after it, sends only a warning, an error, and a failed assertion', () => {
    const { posted, printed } = run(console => {
      const restoreIntercept = consoleIntercept()
      try {
        console.log('a')
        console.warn('b', { c: 1 })
        console.error('d')
        console.assert(true, 'e')
        console.assert(false, 'f')
        console.count('g')
      } finally {
        restoreIntercept()
      }
    })
    expect(posted).toEqual([
      { type: 'console', level: 'warn', args: ['b', '{c: 1}'] },
      { type: 'console', level: 'error', args: ['d'] },
      { type: 'console', level: 'assert', args: [false, 'f'] },
    ])
    expect(printed).toEqual([])
  })

  it('changes nothing in a thread that is no dedicated web worker', () => {
    function test() {
      const { log } = console
      const restore = workerConsoleToPage()
      expect(console.log).toBe(log)
      restore()
      expect(console.log).toBe(log)
    }

    // Node.js and a page know no DedicatedWorkerGlobalScope
    test()
    // The scope exists, but this thread is none
    vi.stubGlobal('DedicatedWorkerGlobalScope', WorkerScopeStub)
    vi.stubGlobal('self', {})
    test()
  })
})

/** Stands in place of the global scope of a dedicated web worker, and keeps what the thread posts */
class WorkerScopeStub {
  readonly posted: unknown[] = []

  postMessage = (message: unknown): void => {
    this.posted.push(message)
  }
}
