import { EMPTY_FUNC } from 'src/common/constants'
import {
  type ConsoleMethod,
  consoleReplace,
} from 'src/common/debug/console/consoleReplace'
import {
  formatAny,
  type FormatAnyOptions,
} from 'src/common/string/format/format-any'

/**
 * Lets the thread that has created this web worker print what the worker writes to its console. In a dedicated web
 * worker, it replaces the console like consoleReplace. A call of `log`, `info`, `debug`, `warn`, `error`, `assert`,
 * `dir`, `dirxml`, or `table` then prints nothing in the worker and goes to that thread, whose WorkerWeb makes the same
 * call on its own console. An argument that is an object, a function, or a symbol arrives there as a text, of a large
 * object only a part. Every other method acts on the console of the worker as before.
 * That thread has to hold the worker in a WorkerWeb from its creation on, because nothing else makes these calls. A call
 * that has not arrived when that thread terminates the worker is lost.
 * Returns a function that ends the sending. In every other thread, such as a page or a thread of Node.js, it changes
 * nothing
 */
export function workerConsoleToPage(): () => void {
  if (
    typeof DedicatedWorkerGlobalScope === 'undefined' ||
    !(self instanceof DedicatedWorkerGlobalScope)
  ) {
    return EMPTY_FUNC
  }
  return consoleReplace((console, level, args: unknown[]) => {
    if (!METHODS_TO_PAGE[level]) {
      console[level](...args)
      return
    }
    const message: WorkerConsoleMessage = {
      type: 'console',
      level,
      args: args.map(toMessageArg),
    }
    self.postMessage(message)
  })
}

/** The message by which a web worker asks the thread that has created it for a call of the console of that thread */
export type WorkerConsoleMessage = {
  type: 'console'
  /** The name of the method to call */
  level: ConsoleMethod
  args: unknown[]
}

/**
 * The methods whose calls the worker sends. They only print their arguments, so the console of another thread prints the
 * same for the same call. Each other method reads or changes what the console of the worker holds, such as a timer, a
 * counter, or a group, and `trace` prints the place of its call. With the console of the page, two workers that run the
 * same code would use one timer and one counter for each label
 */
const METHODS_TO_PAGE: Partial<Record<ConsoleMethod, true>> = {
  log: true,
  info: true,
  debug: true,
  warn: true,
  error: true,
  assert: true,
  dir: true,
  dirxml: true,
  table: true,
}

const FORMAT_OPTIONS: FormatAnyOptions = {
  // The console of the worker would show the properties of an object of a class too
  expandClassInstances: true,
  // An argument can be a large object
  maxDepth: 5,
  maxItems: 10,
}

/**
 * Gives the form in which an argument of a call travels. A message cannot carry a function, a symbol, or an object that
 * holds one of them, and it copies an object of a class as a plain one. So each object, function, and symbol becomes its
 * text. A value of another type stays as it is. So `assert` still gets its condition, which would count as true as the
 * text `false`
 */
function toMessageArg(arg: unknown): unknown {
  const type = typeof arg
  if (
    (type === 'object' && arg != null) ||
    type === 'function' ||
    type === 'symbol'
  ) {
    return formatAny(arg, FORMAT_OPTIONS)
  }
  return arg
}
