import { describe, it, expect } from 'vitest'
import { chromium } from 'playwright'
import { useBrowser } from './useBrowser'
import { useBrowserContext } from './useBrowserContext'
import { testPage } from './testPage'

describe('testPage', () => {
  it(
    'names the browser and the page of a script error once',
    { timeout: 60 * 1000 },
    async () => {
      await useBrowser({ browserType: chromium })(async browser => {
        await useBrowserContext({ browser })(async context => {
          const page = await context.newPage()
          const error = await testPage({
            browser,
            context,
            contextOptions: {},
            page,
            // The check of http errors would fetch the data URL of the page and report it
            filters: {
              http: { urlFilters: [{ value: false, pattern: /^data:/ }] },
            },
            func: async ({ page, abortSignal }) => {
              await page.goto(
                'data:text/html,<script>throw new Error("page error")</script>',
              )
              // The error of the page comes through a call from the page, which can come after goto
              if (!abortSignal.aborted) {
                await new Promise<void>(resolve => {
                  abortSignal.subscribe(() => resolve())
                })
              }
            },
          }).then(
            () => null,
            (error: Error) => error,
          )
          expect(error).not.toBeNull()
          expect(error!.message).toContain('page error')
          expect(error!.message.split('Error in (chromium)').length).toBe(2)
        })
      })
    },
  )
})
