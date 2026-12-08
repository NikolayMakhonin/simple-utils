import { describe, it, expect } from 'vitest'
import { chromium, firefox, webkit } from 'playwright'
import { useBrowser } from '../e2e/test/useBrowser'
import { useBrowserContext } from '../e2e/test/useBrowserContext'
import { clickAll } from './clickAll'

describe('clickAll', () => {
  for (const browserType of [chromium, firefox, webkit]) {
    it(
      `clicks each matching element under parent once, in their order, in ${browserType.name()}`,
      { timeout: 60 * 1000 },
      async () => {
        await useBrowser({ browserType })(async browser => {
          await useBrowserContext({ browser })(async context => {
            const page = await context.newPage()
            await page.setContent(
              '<div id="parent">' +
                '<button onclick="log.textContent += 1">1</button>' +
                '<button onclick="log.textContent += 2">2</button>' +
                '<button onclick="log.textContent += 3">3</button>' +
                '</div>' +
                '<button onclick="log.textContent += 4">4</button>' +
                '<div id="log"></div>',
            )
            const parent = await page.waitForSelector('#parent')
            await clickAll(parent, 'button')
            expect(await page.textContent('#log')).toBe('123')
            await clickAll(parent, 'input')
            expect(await page.textContent('#log')).toBe('123')
          })
        })
      },
    )
  }
})
