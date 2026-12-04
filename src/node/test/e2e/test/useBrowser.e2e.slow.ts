import { describe, it, expect } from 'vitest'
import { chromium } from 'playwright'
import { delayOnErrorSet } from './delayOnError'
import { useBrowser } from './useBrowser'
import { useBrowserContext } from './useBrowserContext'

describe('useBrowser', () => {
  it(
    'waits for the delay on error before it closes the browser',
    { timeout: 60 * 1000 },
    async () => {
      const delayTime = 3000
      delayOnErrorSet(delayTime)
      let timeError = 0
      await expect(
        useBrowser({ browserType: chromium })(async browser => {
          await useBrowserContext({ browser })(() => {
            timeError = performance.now()
            throw new Error('[test] error')
          })
        }),
      ).rejects.toThrow('[test] error')
      // A close of the browser without the wait takes far less than half of the delay
      expect(performance.now() - timeError).toBeGreaterThan(delayTime / 2)
    },
  )
})
