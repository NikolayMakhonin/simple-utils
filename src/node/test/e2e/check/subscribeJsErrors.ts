import { randomUUID } from 'crypto'
import { formatWithOptions, inspect } from 'util'
import type { Frame, Page } from 'playwright'
import { getStackTrace } from 'src/common/debug/stack-trace/getStackTrace'
import { reportErrors } from './reportErrors'
import type { PageError } from './types'

/**
 * Calls onError for each error of the page and its frames from now on:
 * - an error that nothing catches, and a rejection that nothing handles
 * - an element that cannot load its file, such as an image, also inside a shadow tree
 * - a call of console.error or console.warn, and a call of console.assert whose condition is false
 *
 * The message of the error begins with its kind, such as console.warn, and holds what the page gave. If this is an
 * Error, the message holds its stack too. For console.assert, it holds the stack of the call. The stack of the error
 * itself shows who called subscribeJsErrors.
 * The method setContent of the page and of its frames rejects from now on, because it would hide such errors.
 * If the page loads a script from another site without CORS, Chromium and Firefox hide the rejections in this script,
 * so they are missing.
 * An element is missing if it is inside a closed shadow tree that the HTML itself holds, in a template with
 * shadowrootmode. Inside an open one, it can be missing if it fails while the HTML is still loading.
 * If a frame is going to another url at the call, the errors of the document that it leaves can be missing.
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
  filter?: null | ((error: PageError) => boolean)
  onError: (error: Error) => void
}): Promise<void> {
  const stack = getStackTrace()
  // The page can have several subscriptions, and each needs a function of its own there. The name has no hyphens, because
  // Playwright 1.23 writes it into its code for WebKit as an identifier
  const callbackName = `subscribeJsErrors_${randomUUID().replaceAll('-', '_')}`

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

  for (const target of [page, ...page.frames()]) {
    refuseSetContent(target)
  }
  page.on('frameattached', refuseSetContent)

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

  await page.addInitScript(reportErrors, callbackName)
  // An init script does not run in the documents that are open already
  await Promise.all(
    page.frames().map(async frame => {
      try {
        await frame
          .evaluate(reportErrors, callbackName)
          // The call above fails if the frame goes to another url meanwhile. This one does not, but it takes longer,
          // because it brings a large script of Playwright into the page
          .catch(() => frame.waitForFunction(reportErrors, callbackName))
      } catch (error) {
        // The page can remove a frame at any time
        if (!frame.isDetached()) {
          throw error
        }
      }
    }),
  )
}

/**
 * Playwright sets the content by document.open(), which removes the listeners of reportErrors. The wrapper of this
 * method in reportErrors does not get the call, because Playwright makes it in an isolated world
 */
function refuseSetContent(target: Page | Frame): void {
  target.setContent = () =>
    Promise.reject(
      new Error(
        '[test][subscribeJsErrors] setContent would hide the errors of the page. Open the HTML by a url instead:\n' +
          "await page.route(url, route => route.fulfill({ contentType: 'text/html', body: html }))\n" +
          'await page.goto(url)',
      ),
    )
}
