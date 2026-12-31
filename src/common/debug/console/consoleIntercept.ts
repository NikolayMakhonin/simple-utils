import { EMPTY_FUNC } from 'src/common/constants'
import { emitHandlingErrors } from 'src/common/rx/emitHandlingErrors'
import { Subject } from 'src/common/rx/Subject'
import type { IObservable } from 'src/common/rx/types'
import {
  formatAny,
  type FormatAnyOptions,
} from 'src/common/string/format/format-any'
import { formatDateFileName } from 'src/common/string/format/formatDateFileName'
import { clockDateReal } from 'src/common/time/clock-date'
import { ConsoleMethod, consoleReplace } from './consoleReplace'

const FORMAT_OPTIONS: FormatAnyOptions = {
  // A production build often shortens the name of a class to a letter, so the name alone would tell nothing
  expandClassInstances: true,
  // An argument can be a large object
  maxDepth: 5,
  maxItems: 10,
}

/** A call of the console that consoleIntercept has printed */
export type ConsoleMessage = {
  /** The time of the call, in the form of Date.now() */
  date: number
  /** The name of the called method */
  level: ConsoleMethod
  /** Each argument of the call as a text. For `assert`, the first one is the condition, such as `false` */
  args: string[]
}

/** Gives a text such as `2026-12-28_09-05-00 [ERROR] first second`, with the date in the local time zone */
export function consoleMessageToString({
  date,
  level,
  args,
}: ConsoleMessage): string {
  return `${formatDateFileName(new Date(date))} [${level.toUpperCase()}] ${args.join(' ')}`
}

const consoleMessages = /* @__PURE__ */ new Subject<ConsoleMessage>({
  // A listener can call the console itself. With `false`, this inner call is printed, but the listeners do not get it. By
  // default, it would throw
  actionOnCircular: false,
})

/**
 * Gives its listeners each message that consoleIntercept prints, except the messages that a listener itself writes to the
 * console while it gets one. While consoleIntercept does not run, the listeners get nothing
 */
export function getConsoleMessages(): IObservable<ConsoleMessage> {
  return consoleMessages
}

/**
 * Replaces the methods of the global console. Then only `error`, `warn`, and `assert` with a false condition print
 * something. Every other method does nothing, because debug logs cost memory and time in a production build. Returns a
 * function that ends the replacement.
 * The listeners of getConsoleMessages get each printed message. If a listener fails, its error is printed too, and the
 * code that has called the console does not get it. If the listener has thrown this error, the listeners after it do not
 * get the message
 */
export function consoleIntercept(): () => void {
  return consoleReplace((console, level, args: unknown[]) => {
    const isPrinted =
      level === ConsoleMethod.error ||
      level === ConsoleMethod.warn ||
      (level === ConsoleMethod.assert && !args[0])
    if (!isPrinted) {
      return
    }
    console[level](...args)
    if (consoleMessages.hasListeners) {
      const message = {
        date: clockDateReal.value(),
        level,
        args: args.map(o => formatAny(o, FORMAT_OPTIONS)),
      }
      emitHandlingErrors(consoleMessages, message, error => {
        console.error(
          '[consoleIntercept] a listener of getConsoleMessages failed',
          error,
        )
      })
    }
  })
}

/**
 * Shows each message of getConsoleMessages in an alert window. So it shows something only while consoleIntercept runs.
 * Returns a function that ends this. Without a window, such as in Node.js or in a worker, it does nothing
 */
export function alertConsole(options?: null | AlertConsoleOptions): () => void {
  if (typeof window === 'undefined') {
    return EMPTY_FUNC
  }
  const { levels, predicate } = options ?? {}
  return consoleMessages.subscribe(message => {
    const text = message.args.join('\n')
    if (
      (!levels || levels.includes(message.level)) &&
      (!predicate || predicate({ text, message }))
    ) {
      // eslint-disable-next-line no-alert -- To show an alert window is the job of this function
      alert(text)
    }
  })
}

export type AlertConsoleOptions = {
  /** Shows only the messages of these methods of the console. By default, all */
  levels?: null | readonly ConsoleMethod[]
  /** Shows only the messages for which it gives true. `text` is what the window will show. By default, all */
  predicate?:
    null | ((args: { text: string; message: ConsoleMessage }) => boolean)
}
