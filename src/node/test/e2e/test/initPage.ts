import {
  checkPageHttpErrors,
  type RegExpRule,
  type UrlWithError,
} from '../check/checkPageHttpErrors'
import { subscribeJsErrors } from '../check/subscribeJsErrors'
import type { Page } from 'playwright'
import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import * as path from 'path'

export type Filters = {
  js?: null | {
    filter?: null | ((args: { url: URL; error: string }) => boolean)
  }
  http?: null | {
    urlFilters?: null | RegExpRule[]
    errorFilter?: null | ((args: UrlWithError) => boolean)
  }
}

export async function initPage(args: {
  page: Page
  /** for reporting only */
  pageFilePath?: null | string
  abortSignal?: null | IAbortSignalFast
  filters?: null | Filters
}) {
  const { page } = args
  const browserName = page.context().browser()?.browserType().name()
  const abortController = new AbortControllerFast()
  const abortSignal = combineAbortSignals(
    abortController.signal,
    args.abortSignal,
  )
  const onError = (error: Error) => {
    let prefix = `Error in (${browserName}) ${page.url()}\n`
    if (args.pageFilePath) {
      prefix += `    at _ (${path.resolve(args.pageFilePath)}:0:0)\n`
    }
    console.error('[test][initPage] ' + prefix, error)
    abortController.abort(error)
  }
  await subscribeJsErrors({
    page,
    filter: args.filters?.js?.filter,
    onError,
  })
  const checkErrors = async () => {
    await checkPageHttpErrors({
      page,
      urlFilters: args.filters?.http?.urlFilters,
      errorFilter: args.filters?.http?.errorFilter,
    })
    abortSignal.throwIfAborted()
  }

  return {
    abortSignal,
    checkErrors,
  }
}
