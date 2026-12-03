import {
  formatAny,
  type FormatAnyOptions,
} from 'src/common/string/format/formatAny'
import { ConsoleMessageLevel, consoleReplace } from './consoleReplace'
import { Subject } from 'src/common/rx/Subject'
import type { Emit, IObservable } from 'src/common/rx/types'
import { formatDateFileName } from 'src/common/string/format/formatDateFileName'
import { EMPTY_FUNC } from 'src/common/constants'
import { clockDateReal } from 'src/common/time/clock-date'

function consoleArgsToString(args: any[]): string[] {
  const result: string[] = []
  for (let i = 0, len = args.length; i < len; i++) {
    result.push(formatAny(args[i], CONSOLE_MESSAGE_FORMAT_OPTIONS))
  }
  return result
}

const CONSOLE_MESSAGE_FORMAT_OPTIONS: FormatAnyOptions = {
  maxDepth: 5,
  maxItems: 10,
}

export type ConsoleMessage = {
  date: number
  level: ConsoleMessageLevel
  args: string[]
}

export function consoleMessageToString(message: ConsoleMessage): string {
  return `${formatDateFileName(new Date(message.date))} [${message.level.toUpperCase()}] ${message.args.join(' ')}`
}

let consoleMessagesEmit: Emit<ConsoleMessage> | null = null
let _consoleMessages: IObservable<ConsoleMessage> | null = null
/**
 * Emits each console message that consoleIntercept prints.
 * Emits nothing while consoleIntercept does not replace the console
 */
export function getConsoleMessages(): IObservable<ConsoleMessage> {
  if (!_consoleMessages) {
    _consoleMessages = new Subject({
      startStopNotifier: emit => {
        consoleMessagesEmit = emit
        return () => {
          consoleMessagesEmit = null
        }
      },
    })
  }
  return _consoleMessages
}

/**
 * Replaces the console methods, so that the console prints exclusively errors,
 * warnings, and failed assertions, and every other call does nothing.
 * Debug logs of a production build then cost neither memory nor time.
 * Emits every printed call to the subscribers of getConsoleMessages.
 * Returns the function that restores the console methods
 */
export function consoleIntercept() {
  return consoleReplace((console, level, args) => {
    if (level === ConsoleMessageLevel.assert && args[0]) {
      return
    }
    if (
      level === ConsoleMessageLevel.error ||
      level === ConsoleMessageLevel.warn ||
      level === ConsoleMessageLevel.assert
    ) {
      if (consoleMessagesEmit) {
        consoleMessagesEmit({
          date: clockDateReal.value(),
          level,
          args: consoleArgsToString(args),
        })
      }
      console[level](...args)
    }
  })
}

/**
 * Shows in an alert window each message of getConsoleMessages
 * whose level is in levels and which predicate accepts,
 * with no filter for an option that is not set.
 * Does nothing where no window exists.
 * Returns the function that stops showing the messages
 */
export function alertConsole(options?: null | AlertConsoleOptions) {
  if (typeof window === 'undefined') {
    return EMPTY_FUNC
  }
  const levels = options?.levels
  const predicate = options?.predicate
  return getConsoleMessages().subscribe(message => {
    if (levels && !levels.includes(message.level)) {
      return
    }
    const text = message.args.join('\n')
    if (predicate && !predicate({ text, message })) {
      return
    }
    alert(text)
  })
}

export type AlertConsoleOptions = {
  levels?: null | ConsoleMessageLevel[]
  predicate?:
    | null
    | ((args: { text: string; message: ConsoleMessage }) => boolean)
}
