import type { Browser, BrowserContext, BrowserContextOptions } from 'playwright'
import { setPlaywrightPriorityLow } from '../setPlaywrightPriorityLow'
import { delayOnErrorCall } from './delayOnError'

/**
 * Create context and set low priority for playwright processes
 * @see setPlaywrightPriorityLow
 * @see contextClose
 * @see contextCloseOnError
 */
export async function contextCreate(
  browser: Browser,
  options?: null | BrowserContextOptions,
) {
  const context = await browser.newContext(options ?? undefined)
  await setPlaywrightPriorityLow()
  return context
}

/**
 * Simple context close
 *
 * @see contextCreate
 * @see contextCloseOnError
 */
export async function contextClose(context: BrowserContext) {
  await context.close()
}

/**
 * Closes the context after a failed test. With a delay on error set,
 * it returns at once and closes the context after the delay,
 * so that the page stays open for a look while the error is reported
 *
 * @see delayOnErrorSet
 * @see contextCreate
 * @see contextClose
 */
export async function contextCloseOnError(context: BrowserContext) {
  const delayPromise = delayOnErrorCall()
  if (delayPromise) {
    void delayPromise.finally(() =>
      context.close().catch(error => {
        // A browser that closes after the delay closes the context too,
        // and the close of the context then rejects
        if (context.browser()?.isConnected()) {
          console.error(
            '[test][contextCloseOnError] the context did not close',
            error,
          )
        }
      }),
    )
  } else {
    await context.close()
  }
}
