import {
  type Filters,
  testPage,
  useBrowserContext,
} from 'src/node/test/e2e/test'
import { type IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { type Priority } from 'src/common/async/priority/Priority'
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from 'playwright'
import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import {
  createTestVariants,
  type TestVariantsSetArgs,
  type ArgsWithSeed,
} from '@flemist/test-variants'
import { setPlaywrightPriorityLow } from 'src/node/test/e2e/setPlaywrightPriorityLow'
import { Obj } from 'src/common/types'
import type { PromiseLikeOrValue } from 'src/common/types/common'

export type TestE2eArgs = {
  browser: Browser
  contextOptions: BrowserContextOptions
  /** just test name for logs */
  name: string
  url: string
  /** error filters */
  filters?: null | Filters
  pool: IPool
  priority?: null | Priority
}
export type TestE2eFunc<Args = never> = (
  args: TestE2eArgs & Args,
  abortSignal?: null | IAbortSignalFast,
) => Promise<void>
export type TestE2ePageArgs<Args extends Obj> = {
  browser: Browser
  context: BrowserContext
  contextOptions: BrowserContextOptions
  page: Page
  url: string
  /** error filters */
  filters?: null | Filters
  /** check http and js errors */
  checkErrors: () => Promise<void>
  abortSignal: IAbortSignalFast
  /** custom test args */
  args: ArgsWithSeed<Args>
}
export type TestE2ePageFunc<Args extends Obj = never> = (
  args: TestE2ePageArgs<Args>,
) => PromiseLikeOrValue<void>

const abortControllerGlobal = new AbortControllerFast()

let countCompleted = 0
export function createTestE2e<Args extends Obj>(
  testPageFunc: TestE2ePageFunc<Args>,
): TestE2eFunc<Args> {
  return async function testE2e(
    {
      browser,
      contextOptions,
      name,
      url,
      pool,
      priority,
      filters,
      ...args
    }: TestE2eArgs & Args,
    abortSignal?: null | IAbortSignalFast,
  ) {
    const abortSignalCombined = combineAbortSignals(
      abortControllerGlobal.signal,
      abortSignal,
    )

    try {
      await poolRunWait({
        pool: pool,
        count: 1,
        priority: priority,
        abortSignal: abortSignalCombined,
        func: async ({ abortSignal }) => {
          abortSignal!.throwIfAborted()

          await useBrowserContext({
            browser: browser,
            options: contextOptions,
          })(async context => {
            abortSignal!.throwIfAborted()

            const page = await context.newPage()
            await setPlaywrightPriorityLow()

            const browserName = browser.browserType().name()

            const unsubscribe = abortSignal!.subscribe(() => {
              if (!page.isClosed()) {
                page.close({
                  // reason: reason?.message,
                  runBeforeUnload: false,
                })
                context.close({
                  // reason: reason?.message,
                })
              }
            })

            try {
              console.log(
                `[test][createTestE2e] START ${name} (${browserName}): ${url}`,
              )
              await testPage({
                browser,
                context,
                contextOptions,
                page,
                abortSignal,
                filters: filters,
                func: async ({
                  browser,
                  context,
                  contextOptions,
                  page,
                  filters,
                  checkErrors,
                  abortSignal,
                }) => {
                  await testPageFunc({
                    browser,
                    context,
                    contextOptions,
                    page,
                    url,
                    filters,
                    checkErrors,
                    abortSignal,
                    args: args as any,
                  })
                },
              })
              console.log(
                `[test][createTestE2e] END [${countCompleted++}] ${name} (${browserName}): ${url}`,
              )
            } catch (error: any) {
              if (abortSignal!.aborted || error instanceof AbortError) {
                console.log(
                  `[test][createTestE2e] ABORTED ${name} (${browserName}): ${url}`,
                )
                return
              }
              console.log(
                `[test][createTestE2e] ERROR ${name} (${browserName}): ${url}`,
              )
              if (!abortControllerGlobal.signal.aborted) {
                unsubscribe()
              }
              abortControllerGlobal.abort()
              throw error
            }
          })
        },
      })
    } catch (error: any) {
      if (error instanceof AbortError) {
        return
      }
      throw error
    }
  }
}

export function createTestE2eVariants<Args extends Obj = never>(
  func: TestE2ePageFunc<Args>,
): TestVariantsSetArgs<TestE2eArgs & Args> {
  const testE2e = createTestE2e(func)
  return createTestVariants<TestE2eArgs & Args>(async args => {
    return await testE2e(args)
  })
}
