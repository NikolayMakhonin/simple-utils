import { describe, it, expect } from 'vitest'
import { chromium } from 'playwright'
import { Pool } from 'src/common/async/pool/Pool'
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
        const testArgs = {
          browser,
          contextOptions: {},
          name: 'test',
          url: 'about:blank',
          pool: new Pool(1),
          // Empty url filters leave out every resource of the check of http errors
          filters: { http: { urlFilters: [] } },
        }
        await expect(
          testE2e({ ...testArgs, shouldFail: true }),
        ).rejects.toThrow('[test] failed test')
        await testE2e({ ...testArgs, shouldFail: false })
      })
      expect(countRuns).toBe(2)
    },
  )
})
