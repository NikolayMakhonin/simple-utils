import type {
  Page,
  Browser,
  BrowserContext,
  BrowserContextOptions,
} from 'playwright'
import type { InitPageResult, PageErrorFilters } from './initPage'
import type { PromiseLikeOrValue } from 'src/common/types/common'

/** The abortSignal and checkErrors are those of initPage */
export type TestPageFuncArgs = InitPageResult & {
  browser: Browser
  context: BrowserContext
  contextOptions: BrowserContextOptions
  page: Page
  filters?: null | PageErrorFilters
}

export type TestPageFunc = (args: TestPageFuncArgs) => PromiseLikeOrValue<void>
