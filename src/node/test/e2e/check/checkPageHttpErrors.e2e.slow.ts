import { describe, it, expect } from 'vitest'
import { chromium } from 'playwright'
import { useBrowser } from '../test/useBrowser'
import { useBrowserContext } from '../test/useBrowserContext'
import { getPageHttpErrors } from './checkPageHttpErrors'

describe('getPageHttpErrors', () => {
  it(
    'leaves the timeouts of the caller unchanged',
    { timeout: 60 * 1000 },
    async () => {
      await useBrowser({ browserType: chromium })(async browser => {
        await useBrowserContext({ browser })(async context => {
          const page = await context.newPage()
          const timeouts = {}
          // Empty url filters leave out every resource, so the page needs no content
          await getPageHttpErrors({ page, urlFilters: [], timeouts })
          expect(timeouts).toEqual({})
        })
      })
    },
  )

  it(
    'gives the status of a failed resource as a string',
    { timeout: 60 * 1000 },
    async () => {
      await useBrowser({ browserType: chromium })(async browser => {
        await useBrowserContext({ browser })(async context => {
          const page = await context.newPage()
          // Playwright answers the requests of this origin, so the test needs no server
          await page.route('https://example.test/**', route =>
            route.fulfill(
              route.request().url().endsWith('/missing.png')
                ? { status: 404 }
                : {
                    contentType: 'text/html',
                    body: '<img src="/missing.png">',
                  },
            ),
          )
          await page.goto('https://example.test/')
          const errors = await getPageHttpErrors({ page })
          expect(errors?.map(o => o.error)).toEqual(['404'])
        })
      })
    },
  )
})
