import { describe, it, expect } from 'vitest'
import { chromium, type Browser } from 'playwright'
import { Pool } from 'src/common/async/pool/Pool'
import { AbortSignalMock } from 'src/common/async/abort/-test/AbortSignalMock'
import { useBrowser } from '../e2e/test/useBrowser'
import { createTestE2e } from './createTestE2e'

describe('createTestE2e', () => {
  it(
    'runs a test after an earlier test failed',
    { timeout: 60 * 1000 },
    async () => {
      let countRuns = 0
      const testE2e = createTestE2e<{ shouldFail: boolean }>(
        async ({ args }) => {
          countRuns++
          if (args.shouldFail) {
            throw new Error('[test] failed test')
          }
        },
      )
      await useBrowser({ browserType: chromium })(async browser => {
        const testArgs = getTestArgs(browser)
        await expect(
          testE2e({ ...testArgs, shouldFail: true }),
        ).rejects.toThrow('[test] failed test')
        await testE2e({ ...testArgs, shouldFail: false })
      })
      expect(countRuns).toBe(2)
    },
  )

  it(
    'leaves no subscription on the signal of the call after the test',
    { timeout: 60 * 1000 },
    async () => {
      const testE2e = createTestE2e<{ shouldFail: boolean }>(({ args }) => {
        if (args.shouldFail) {
          throw new Error('[test] failed test')
        }
      })
      const abortSignal = new AbortSignalMock()
      await useBrowser({ browserType: chromium })(async browser => {
        await testE2e(
          { ...getTestArgs(browser), shouldFail: false },
          abortSignal,
        )
        expect(abortSignal.subscriptionCount).toBe(0)
        await expect(
          testE2e({ ...getTestArgs(browser), shouldFail: true }, abortSignal),
        ).rejects.toThrow('[test] failed test')
        expect(abortSignal.subscriptionCount).toBe(0)
      })
    },
  )
})

/** The arguments of a call of a test of about:blank in the browser, with a pool of its own */
function getTestArgs(browser: Browser) {
  return {
    browser,
    contextOptions: {},
    name: 'test',
    url: 'about:blank',
    pool: new Pool(1),
    // Empty url filters leave out every resource of the check of http errors
    filters: { http: { urlFilters: [] } },
  }
}
