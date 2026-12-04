import { describe, it, expect } from 'vitest'
import { chromium, firefox, webkit } from 'playwright'
import { useBrowser } from '../e2e/test/useBrowser'
import { useBrowserContext } from '../e2e/test/useBrowserContext'
import { getAllElements } from './getAllElements'

describe('getAllElements', () => {
  for (const browserType of [chromium, firefox, webkit]) {
    it(
      `leaves custom properties out in ${browserType.name()}`,
      { timeout: 60 * 1000 },
      async () => {
        await useBrowser({ browserType })(async browser => {
          await useBrowserContext({ browser })(async context => {
            const page = await context.newPage()
            await page.setContent('<div style="--color: red"></div>')
            const html = await page.evaluate(getAllElements, {})
            const div = html.childs![1].childs![0]
            expect(Object.keys(div.style!._)).not.toContain('--color')
          })
        })
      },
    )
  }
})
