import { randomUUID } from 'crypto'
import { formatWithOptions, inspect } from 'util'
import type { Page } from 'playwright'
import { getStackTrace } from 'src/common/debug/stack-trace/getStackTrace'
import { reportElementErrors } from './reportElementErrors'
import type { OnError, UrlWithError } from './types'

/**
 * Calls onError for each error of the page and its frames, from the next navigation of the page on:
 * - an error that nothing catches, and a rejection that nothing handles
 * - an element that cannot load its file, such as an image, also inside a shadow tree
 * - a call of console.error or console.warn, and a call of console.assert whose condition is false
 *
 * The message of the error begins with its kind, such as console.warn, and holds what the page gave. If this is an
 * Error, the message holds its stack too. For console.assert, it holds the stack of the call. The stack of the error
 * itself shows who called subscribeJsErrors.
 * If the page loads a script from another site without CORS, Chromium and Firefox hide the rejections in this script,
 * so they are missing.
 * An element is missing if it is inside a closed shadow tree that the HTML itself holds, in a template with
 * shadowrootmode. Inside an open one, it can be missing if the server sends the HTML in parts.
 * Of a web worker of the page, it gets an error that nothing catches there, as an error of the page. A worker has a
 * console of its own. A call of that console comes only if the page makes the same call on its own console, which
 * workerConsoleToPage is for. A rejection that nothing handles in a worker does not reach the page, so it is missing
 */
export async function subscribeJsErrors({
  page,
  filter,
  onError,
}: {
  page: Page
  /** Gives true for an error that onError should get. Its url is that of the page */
  filter?: null | ((error: UrlWithError) => boolean)
  onError: OnError
}): Promise<void> {
  const stack = getStackTrace()
  // The page can have several subscriptions, and each needs a function of its own there
  const callbackName = `subscribeJsErrors_${randomUUID()}`

  function handleError(source: string, values: unknown[]) {
    // Playwright gives every error the class Error, so util would print the TypeError of a page as Error [TypeError].
    // The stack holds the name, the message, and the place of the error
    const printable = values.map(o =>
      o instanceof Error ? { [inspect.custom]: () => o.stack } : o,
    )
    const text = `${source}: ${formatWithOptions({ depth: null }, ...printable)}`
    if (filter && !filter({ url: new URL(page.url()), error: text })) {
      return
    }
    const error = new Error(text)
    error.stack = `${String(error)}\n${stack}`
    onError(error)
  }

  await page.exposeFunction(
    callbackName,
    (source: string, ...values: unknown[]) => {
      // If this function threw an error, Playwright would pass it to the page, and no test would see it. An error of
      // filter or onError in a microtask is an uncaught exception of Node.js instead
      queueMicrotask(() => {
        handleError(source, values)
      })
    },
  )

  await page.addInitScript(reportScriptErrors, callbackName)
  await page.addInitScript(reportElementErrors, callbackName)
}

type Report = (source: string, ...values: unknown[]) => void

/**
 * Calls the function `callbackName` of the window for each error of a script, also for one that the script writes to
 * the console. Playwright sends the text of this function to the page and runs it there before the scripts of the page.
 * So the function cannot use anything else of this file
 */
function reportScriptErrors(callbackName: string): void {
  function report(source: string, ...values: unknown[]) {
    const callbacks = window as unknown as Record<string, Report>
    callbacks[callbackName](source, ...values)
  }

  const consoleOriginal = { ...console }
  for (const method of ['warn', 'error'] as const) {
    console[method] = (...args: unknown[]) => {
      report(`console.${method}`, ...args)
      consoleOriginal[method](...args)
    }
  }
  console.assert = (condition?: boolean, ...args: unknown[]) => {
    if (!condition) {
      // Many assertions have no message, so only the stack shows which one has failed
      report('console.assert', ...args, new Error('Assertion failed'))
    }
    consoleOriginal.assert(condition, ...args)
  }

  // With capture, these listeners run before those of the page, so the page cannot stop the events before them
  window.addEventListener(
    'error',
    event => {
      // An element that cannot load its file gives this event too, which reportElementErrors handles
      if (!(event.target instanceof Element)) {
        report('window error', event.error ?? event.message)
      }
    },
    { capture: true },
  )
  window.addEventListener(
    'unhandledrejection',
    event => {
      report('window unhandledrejection', event.reason)
    },
    { capture: true },
  )
}
