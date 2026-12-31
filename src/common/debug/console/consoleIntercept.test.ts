import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitMicrotasks } from 'src/common/async/wait/waitMicrotasks'
import type { Listener } from 'src/common/rx/types'
import { clockDateReal } from 'src/common/time/clock-date'
import {
  alertConsole,
  type AlertConsoleOptions,
  consoleIntercept,
  type ConsoleMessage,
  consoleMessageToString,
  getConsoleMessages,
} from './consoleIntercept'
import { consoleReplace } from './consoleReplace'

/** Calls func while consoleIntercept runs. Gives the calls that it has printed, and the messages that a listener has got */
function intercept(func: () => void, listener?: Listener<ConsoleMessage>) {
  const printed: unknown[][] = []
  const messages: ConsoleMessage[] = []
  const unsubscribe = getConsoleMessages().subscribe(message => {
    messages.push(message)
    return listener?.(message)
  })
  // Stands in place of the original console, so that the test prints nothing
  const restoreBase = consoleReplace((_console, level, args: unknown[]) => {
    printed.push([level, ...args])
  })
  const restoreIntercept = consoleIntercept()
  try {
    func()
  } finally {
    restoreIntercept()
    restoreBase()
    unsubscribe()
  }
  return { printed, messages }
}

describe('consoleIntercept', () => {
  it('prints and emits only error, warn, and assert with a false condition', () => {
    const dateStart = clockDateReal.value()
    const { printed, messages } = intercept(() => {
      console.log('a')
      console.warn('b', { c: 1 })
      console.error('d')
      console.assert(true, 'passed')
      console.assert(1 as unknown as boolean, 'passed')
      console.assert(false, 'failed')
    })
    expect(printed).toEqual([
      ['warn', 'b', { c: 1 }],
      ['error', 'd'],
      ['assert', false, 'failed'],
    ])
    expect(messages.map(({ level, args }) => [level, ...args])).toEqual([
      ['warn', 'b', '{c: 1}'],
      ['error', 'd'],
      ['assert', 'false', 'failed'],
    ])
    expect(messages[0].date).toBeGreaterThanOrEqual(dateStart)
    expect(messages[0].date).toBeLessThanOrEqual(clockDateReal.value())
  })

  it('emits the arguments as texts, of a large object only a part', () => {
    const items = Array.from({ length: 11 }, (_, i) => i)
    const deep = { a: { a: { a: { a: { a: { a: 1 } } } } } }
    const { messages } = intercept(() => {
      console.warn('a', null, undefined, 1, items, deep)
    })
    expect(messages[0].args).toEqual([
      'a',
      'null',
      'undefined',
      '1',
      '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...]',
      '{a: {a: {a: {a: {a: Object}}}}}',
    ])
  })

  it('emits an object of a class with its properties, and a function as its name', () => {
    class Item {
      a = 1
    }
    function func() {}
    const { messages } = intercept(() => {
      console.warn(new Item(), { func })
    })
    expect(messages[0].args).toEqual(['Item {a: 1}', '{func: function func}'])
  })

  it('prints an error of a listener after the message, and does not throw it', async () => {
    const error = new Error('listener')
    const listeners: Listener<ConsoleMessage>[] = [
      () => {
        throw error
      },
      () => Promise.reject(error),
    ]
    for (const listener of listeners) {
      const { printed } = intercept(() => {
        console.error('message')
      }, listener)
      await waitMicrotasks()
      expect(printed).toEqual([
        ['error', 'message'],
        [
          'error',
          '[consoleIntercept] a listener of getConsoleMessages failed',
          error,
        ],
      ])
    }
  })

  it('prints a call of the console inside a listener, but does not emit it', () => {
    const { printed, messages } = intercept(
      () => {
        console.error('outer')
      },
      () => {
        console.error('inner')
      },
    )
    expect(printed).toEqual([
      ['error', 'outer'],
      ['error', 'inner'],
    ])
    expect(messages.map(o => o.args)).toEqual([['outer']])
  })

  it('every method of the console other than error, warn, and assert prints nothing', () => {
    // The methods of the Console Standard, listed apart from the code under test, so that a method that the code misses
    // fails the test
    const methods = [
      'log',
      'info',
      'debug',
      'trace',
      'dir',
      'dirxml',
      'table',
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
    const calledMethods: string[] = []
    const spies = methods.map(method =>
      vi.spyOn(console, method).mockImplementation(() => {
        calledMethods.push(method)
      }),
    )
    const restoreIntercept = consoleIntercept()
    try {
      methods.forEach(method => {
        console[method]()
      })
    } finally {
      restoreIntercept()
      spies.forEach(o => {
        o.mockRestore()
      })
    }
    expect(calledMethods).toEqual([])
  })
})

describe('consoleMessageToString', () => {
  it('gives the local date, the method, and the arguments', () => {
    const date = new Date(2026, 11, 28, 9, 5, 0).getTime()
    expect(
      consoleMessageToString({
        date,
        level: 'error',
        args: ['first', 'second'],
      }),
    ).toBe('2026-12-28_09-05-00 [ERROR] first second')
  })
})

describe('alertConsole', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the messages that fit levels and predicate, until the returned function is called', () => {
    // The alert of a browser waits for a person. Node.js has neither an alert nor a window
    const alertStub = vi.fn()
    vi.stubGlobal('alert', alertStub)
    if (typeof window === 'undefined') {
      vi.stubGlobal('window', globalThis)
    }
    function test(
      options: null | undefined | AlertConsoleOptions,
      expected: string[],
    ) {
      alertStub.mockClear()
      const unsubscribe = alertConsole(options)
      intercept(() => {
        console.error('a', 1)
        console.warn('b')
      })
      unsubscribe()
      intercept(() => {
        console.error('late')
      })
      expect(alertStub.mock.calls).toEqual(expected.map(o => [o]))
    }

    test(undefined, ['a\n1', 'b'])
    test(null, ['a\n1', 'b'])
    test({ levels: ['warn'] }, ['b'])
    test({ predicate: ({ text }) => text === 'b' }, ['b'])
    test({ predicate: ({ message }) => message.level === 'error' }, ['a\n1'])
    test({ levels: ['error'], predicate: ({ text }) => text === 'b' }, [])
  })
})
