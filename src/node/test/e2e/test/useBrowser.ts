import type { Browser, BrowserType, LaunchOptions } from 'playwright'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import { delayOnErrorWait } from './delayOnError'

export function useBrowser<T = void>({
  browserType,
  options,
}: {
  browserType: BrowserType
  options?: null | LaunchOptions
}) {
  return async function _useBrowser(
    func: (browser: Browser) => PromiseLikeOrValue<T>,
  ): Promise<T> {
    const browser = await browserType.launch(options ?? undefined)
    try {
      return await func(browser)
    } finally {
      // A delay on error keeps the page of a failed test open,
      // which a close of the browser would end at once
      await delayOnErrorWait()
      await browser.close()
    }
  }
}
