import { describe, expect, it, vi } from 'vitest'
import {
  type BrowserType,
  chromium,
  firefox,
  type Page,
  webkit,
} from 'playwright'
import { delay } from 'src/common/async/wait/delay'
import { useBrowser } from '../test/useBrowser'
import { useBrowserContext } from '../test/useBrowserContext'
import { subscribeJsErrors } from './subscribeJsErrors'

// Playwright answers every request to this site, so the test needs no server
const SITE = 'https://example.test'
const PAGES: Record<string, string> = {
  // The image gets a page in place of an image
  '/errors': `<!DOCTYPE html>
    <script>
      // The listeners of the page do not hide its errors
      for (const name of ['error', 'unhandledrejection']) {
        addEventListener(name, event => event.stopImmediatePropagation(), true)
      }
    </script>
    <script>throw new TypeError('thrown')</script>
    <script>Promise.reject(new Error('rejected'))</script>
    <script>
      dispatchEvent(new ErrorEvent('error', { message: 'only a message' }))
      const item = { a: { b: { c: { id: 1n } } } }
      console.error('%s with', 'Item', item, new Error('logged'))
      console.warn('warned')
      console.assert(true, 'holds')
      console.assert(false, 'a total of %s', 1)
      console.assert(false)
    </script>
    <img src="/frame">
    <iframe src="/frame"></iframe>
    <script>
      // Inside the frame, this image still has the class Element of the page, not that of the frame
      addEventListener('load', () => {
        const img = document.createElement('img')
        document.querySelector('iframe').contentDocument.body.append(img)
        img.src = '/frame?moved'
      })
      const frame = document.createElement('iframe')
      document.body.append(frame)
      frame.contentDocument.write('<script>throw new Error("written")<\\/script>')
      frame.contentDocument.close()
    </script>`,
  '/frame': `<script>throw new Error('thrown in a frame')</script>`,
  '/shadow': `<!DOCTYPE html>
    <div id="open"></div>
    <div id="closed"></div>
    <div id="light"></div>
    <script>
      function addLater(parent, name) {
        addEventListener('load', () => {
          parent.setHTMLUnsafe(
            '<div><template shadowrootmode="open"><img src="/frame?later-' + name + '"></template></div>',
          )
        })
      }
      for (const mode of ['open', 'closed']) {
        const tree = document.getElementById(mode).attachShadow({ mode })
        tree.innerHTML = '<p></p><img src="/frame?' + mode + '">'
        addLater(tree.firstChild, mode)
      }
      addLater(document.getElementById('light'), 'light')
    </script>
    <!-- With a script before the template, the browser adds the element and its shadow tree in two steps -->
    <div>
      <script></script>
      <template shadowrootmode="open">
        <img src="/frame?html">
        <div><template shadowrootmode="open"><img src="/frame?nested"></template></div>
      </template>
    </div>
    <div><script src="/slow"></script><template shadowrootmode="open"><img src="/frame?last"></template></div>
    <!-- The event of an element in a slot goes through the shadow tree and through the page -->
    <div><template shadowrootmode="open"><slot></slot></template><img src="/frame?slot"></div>
    <iframe src="/tree"></iframe>`,
  '/slow': '',
  '/tree': `<!DOCTYPE html>
    <div><template shadowrootmode="open"><img src="/frame?tree"></template></div>`,
  // Each frame gets its document by another method after the load. Each of these calls removes all listeners of the frame
  '/open': `<!DOCTYPE html>
    <iframe></iframe>
    <iframe></iframe>
    <iframe></iframe>
    <iframe></iframe>
    <script>
      addEventListener('load', () => {
        ['open', 'write', 'writeln'].forEach((method, i) => {
          const { contentDocument } = document.querySelectorAll('iframe')[i]
          const texts = [
            '<script>throw new Error("thrown ' + method + '")<\\/script>',
            '<script>Promise.reject(new Error("rejected ' + method + '"))<\\/script>',
            '<img src="/frame?' + method + '">',
            '<p><template shadowrootmode="open"><img src="/frame?tree-' + method + '"></template></p>',
          ]
          const doc = method === 'open' ? contentDocument.open() : contentDocument
          doc[method === 'writeln' ? 'writeln' : 'write'](...texts)
          doc.close()
        })
        const { contentDocument } = document.querySelectorAll('iframe')[3]
        contentDocument.open()
        contentDocument.close()
        contentDocument.body.innerHTML = '<img src="/frame?without-write">'
      })
    </script>`,
  // On this page, document.write() takes only a text that a policy has made
  '/trusted': `<!DOCTYPE html>
    <meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'">
    <script>
      const policy = trustedTypes.createPolicy('page', { createHTML: o => o })
      addEventListener('load', () => {
        document.write(policy.createHTML('<script>throw new Error("written")<\\/script>'))
        document.close()
      })
    </script>`,
  '/present': `<!DOCTYPE html>
    <div><template shadowrootmode="open"></template></div>
    <iframe srcdoc="<p></p>"></iframe>`,
  '/console': `<script>
      console.error('left out')
      console.error('kept')
    </script>`,
}

describe('subscribeJsErrors', () => {
  for (const browserType of [chromium, firefox, webkit]) {
    it(`names every error of a page and its frames with its place, in ${browserType.name()}`, async () => {
      await usePage(browserType, async page => {
        const consoleTypes: string[] = []
        page.on('console', message => {
          consoleTypes.push(message.type())
        })
        const errors = await subscribe(page)
        await page.goto(`${SITE}/errors`)
        const expected = [
          /^window error: TypeError: thrown\n.*https:\/\/example\.test\/errors/u,
          /^window error: Error: thrown in a frame\n.*https:\/\/example\.test\/frame/u,
          /^window error: Error: written\n[^]*https:\/\/example\.test\/errors/u,
          /^window unhandledrejection: Error: rejected\n.*https:\/\/example\.test\/errors/u,
          /^window error: only a message$/u,
          /^element error: <img src="\/frame">$/u,
          /^element error: <img src="\/frame\?moved">$/u,
          /^console\.error: Item with \{\s+a: \{ b: \{ c: \{ id: 1n \} \} \}\s+\} Error: logged\n.*https:\/\/example\.test\/errors/u,
          /^console\.warn: warned$/u,
          /^console\.assert: a total of 1 Error: Assertion failed\n[^]*https:\/\/example\.test\/errors/u,
          /^console\.assert: Error: Assertion failed\n[^]*https:\/\/example\.test\/errors/u,
        ].map((o): unknown => expect.stringMatching(o))
        await expect
          .poll(() => errors)
          .toEqual(expect.arrayContaining(expected))
        expect(errors).toHaveLength(expected.length)
        // The console of the page still prints
        expect(consoleTypes).toEqual(
          expect.arrayContaining(['error', 'warning', 'assert']),
        )
      })
    })

    it(`sees the elements inside shadow trees, in ${browserType.name()}`, async () => {
      await usePage(browserType, async page => {
        const errors = await subscribe(page)
        await page.goto(`${SITE}/shadow`)
        const expected = [
          'open',
          'closed',
          'html',
          'nested',
          'last',
          'slot',
          'tree',
          'later-light',
          'later-open',
          'later-closed',
        ].map(o => `element error: <img src="/frame?${o}">`)
        await expect.poll(() => new Set(errors)).toEqual(new Set(expected))
        expect(errors).toHaveLength(expected.length)
      })
    })

    it(`sees the errors of a document that open, write, or writeln has opened anew, in ${browserType.name()}`, async () => {
      await usePage(browserType, async page => {
        const errors = await subscribe(page)
        await page.goto(`${SITE}/open`)
        const expected = ['open', 'write', 'writeln'].flatMap(o => [
          `window error: Error: thrown ${o}`,
          `window unhandledrejection: Error: rejected ${o}`,
          `element error: <img src="/frame?${o}">`,
          `element error: <img src="/frame?tree-${o}">`,
        ])
        expected.push('element error: <img src="/frame?without-write">')
        await expect
          .poll(() => new Set(errors.map(o => o.split('\n')[0])))
          .toEqual(new Set(expected))
        expect(errors).toHaveLength(expected.length)
      })
    })
  }

  it('sees the error of a script that a page with Trusted Types writes', async () => {
    await usePage(chromium, async page => {
      const errors = await subscribe(page)
      await page.goto(`${SITE}/trusted`)
      await expect
        .poll(() => errors)
        .toEqual([expect.stringMatching(/^window error: Error: written\n/u)])
    })
  })

  it('watches a page that is open already, with its frames and shadow trees', async () => {
    await usePage(chromium, async page => {
      await page.goto(`${SITE}/present`)
      const errors = await subscribe(page)
      for (const frame of page.frames()) {
        await frame.evaluate(() => {
          console.error('logged')
        })
      }
      await page.evaluate(() => {
        const { shadowRoot } = document.querySelector('div')!
        shadowRoot!.innerHTML = '<img src="/frame">'
      })
      await expect
        .poll(() => errors)
        .toEqual([
          'console.error: logged',
          'console.error: logged',
          'element error: <img src="/frame">',
        ])
    })
  })

  it('gives each error once if the page goes to another url meanwhile', async () => {
    await usePage(chromium, async page => {
      vi.spyOn(page.mainFrame(), 'evaluate').mockImplementationOnce(
        async () => {
          await page.goto(`${SITE}/tree`)
          // Playwright rejects like this if the document goes away during the call
          throw new Error('Execution context was destroyed')
        },
      )
      const errors = await subscribe(page)
      await page.evaluate(() => {
        console.error(1)
        console.error(2)
      })
      await expect.poll(() => errors.at(-1)).toBe('console.error: 2')
      expect(errors).toEqual([
        'element error: <img src="/frame?tree">',
        'console.error: 1',
        'console.error: 2',
      ])
    })
  })

  // Up to version 1.52, the function looks itself up in the window at each call. Version 1.23 writes its name into the code
  // for WebKit as an identifier
  it('works with the functions that old versions of Playwright put into a page', async () => {
    await usePage(chromium, async page => {
      vi.spyOn(page, 'exposeFunction').mockImplementationOnce(
        async (name, callback) => {
          expect(name).toMatch(/^[a-z_]\w*$/iu)
          await page.exposeFunction(`${name}_present`, callback)
          await page.addInitScript(o => {
            const globals = window as unknown as Record<string, () => unknown>
            globals[o] = (...args) => {
              if (!(o in globals)) {
                throw new Error(`The window has no function ${o}`)
              }
              return globals[`${o}_present`](...args)
            }
          }, name)
        },
      )
      const errors = await subscribe(page)
      await page.goto(`${SITE}/console`)
      await expect
        .poll(() => errors)
        .toEqual(['console.error: left out', 'console.error: kept'])
    })
  })

  it('a page that does not get the function of Playwright works as without the check', async () => {
    await usePage(chromium, async page => {
      vi.spyOn(page, 'exposeFunction').mockResolvedValueOnce(undefined)
      const errors = await subscribe(page)
      await page.evaluate(() => {
        console.error('logged')
      })
      expect(errors).toEqual([])
    })
  })

  it('does not mind a frame that the page removes meanwhile, but rejects if it cannot watch the page', async () => {
    await usePage(chromium, async page => {
      await page.goto(`${SITE}/present`)
      const frames = page.frames()
      await page.evaluate(() => {
        document.querySelector('iframe')!.remove()
      })
      const framesMock = vi.spyOn(page, 'frames').mockReturnValue(frames)
      await subscribeJsErrors({ page, onError: () => {} })
      expect(frames.map(o => o.isDetached())).toEqual([false, true])
      framesMock.mockRestore()

      // Only reportErrors needs this method. Without MutationObserver, the script that Playwright brings into the page for
      // the second try would fail too, and hide a reportErrors that does nothing then
      await page.evaluate(() => {
        Reflect.deleteProperty(Element.prototype, 'attachShadow')
      })
      await expect(
        subscribeJsErrors({ page, onError: () => {} }),
      ).rejects.toThrow('Cannot create proxy with a non-object')
    })
  })

  it('setContent of the page and of its frames rejects, and names the way that works', async () => {
    await usePage(chromium, async page => {
      await subscribeJsErrors({ page, onError: () => {} })
      await page.goto(`${SITE}/present`)
      for (const target of [page, ...page.frames()]) {
        await expect(target.setContent('<p></p>')).rejects.toThrow('page.goto')
      }
    })
  })

  it('filter gets the url of the page and the text of an error, and can leave the error out', async () => {
    await usePage(chromium, async page => {
      const errors: string[] = []
      await subscribeJsErrors({
        page,
        filter: ({ url, error }) =>
          url.href === `${SITE}/console` && error !== 'console.error: left out',
        onError: error => {
          errors.push(error.message)
        },
      })
      await page.goto(`${SITE}/console`)
      await expect.poll(() => errors).toEqual(['console.error: kept'])
    })
  })

  it('every subscription of a page gets its errors, and their stack shows who subscribed', async () => {
    await usePage(chromium, async page => {
      const errors: Error[] = []
      for (let i = 0; i < 2; i++) {
        await subscribeJsErrors({
          page,
          onError: error => {
            errors.push(error)
          },
        })
      }
      await page.goto(`${SITE}/frame`)
      await expect.poll(() => errors).toHaveLength(2)
      errors.forEach(({ message, stack }) => {
        expect(message).toContain('thrown in a frame')
        expect(stack).toContain(`Error: ${message}\n`)
        expect(stack).toContain('subscribeJsErrors.e2e.slow')
      })
    })
  })

  it('an error that filter or onError throws is an uncaught exception', async () => {
    const errorFilter = new Error('filter')
    const errorOnError = new Error('onError')
    const uncaught: unknown[] = []
    function onUncaughtException(error: unknown) {
      uncaught.push(error)
    }
    process.on('uncaughtException', onUncaughtException)
    try {
      await usePage(chromium, async page => {
        await subscribeJsErrors({
          page,
          filter: () => {
            throw errorFilter
          },
          onError: () => {},
        })
        await subscribeJsErrors({
          page,
          onError: () => {
            throw errorOnError
          },
        })
        await page.goto(`${SITE}/frame`)
        await expect
          .poll(() => uncaught)
          .toEqual(expect.arrayContaining([errorFilter, errorOnError]))
        expect(uncaught).toHaveLength(2)
      })
    } finally {
      process.off('uncaughtException', onUncaughtException)
    }
  })
})

/** Gives a list that gets the message of each error of the page */
async function subscribe(page: Page): Promise<string[]> {
  const errors: string[] = []
  await subscribeJsErrors({
    page,
    onError: error => {
      errors.push(error.message)
    },
  })
  return errors
}

async function usePage(
  browserType: BrowserType,
  func: (page: Page) => Promise<void>,
) {
  await useBrowser({ browserType })(async browser => {
    await useBrowserContext({ browser })(async context => {
      await context.route('**/*', async route => {
        const { pathname } = new URL(route.request().url())
        if (pathname === '/slow') {
          await delay(300)
        }
        await route.fulfill({
          contentType: 'text/html',
          body: PAGES[pathname],
        })
      })
      await func(await context.newPage())
    })
  })
}
