import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from 'playwright'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { getErrorPrefix } from './getErrorPrefix'
import { initPage, type PageErrorFilters } from './initPage'
import type { TestPageFunc } from './types'

export type TestPageArgs = {
  browser: Browser
  context: BrowserContext
  contextOptions: BrowserContextOptions
  page: Page
  abortSignal?: null | IAbortSignalFast
  filters?: null | PageErrorFilters
  func: TestPageFunc
  /** The file of the code of the page. The errors name it, so that an IDE can open it */
  pageFilePath?: null | string
}

/**
 * Runs func, which tests the page. It fails with the error of func, or with an error of the page that checkErrors of
 * initPage finds. The message and the stack of the error start with the browser, the url of the page, and pageFilePath
 */
export async function testPage({
  func,
  pageFilePath,
  ...args
}: TestPageArgs): Promise<void> {
  try {
    const { abortSignal, checkErrors } = await initPage({
      ...args,
      pageFilePath,
    })
    await func({ ...args, abortSignal, checkErrors })
    await checkErrors()
  } catch (error) {
    // The reason of an abort from outside is no error of this page, and other tests can share it
    if (error instanceof Error && error !== args.abortSignal?.reason) {
      // The page goes into the error itself. If a new error had this error as its cause, vitest would not show the failed
      // line of the test, because it shows the code only for the outer error
      const { message, stack } = error
      const prefix = getErrorPrefix({ page: args.page, pageFilePath })
      // An assignment would throw for a DOMException, whose message has no setter
      Object.defineProperty(error, 'message', {
        value: prefix + message,
        writable: true,
        configurable: true,
      })
      error.stack = prefix + (stack ?? message)
    }
    throw error
  }
}
