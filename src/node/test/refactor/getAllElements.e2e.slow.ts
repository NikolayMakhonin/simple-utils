import {
  type BrowserType,
  chromium,
  firefox,
  type Page,
  webkit,
} from 'playwright'
import { describe, expect, it } from 'vitest'
import { useBrowser } from '../e2e/test/useBrowser'
import { getAllElements } from './getAllElements'
import type {
  PageElement,
  GetAllElementsArgs,
  GetAllElementsFilters,
} from './types'

const RED = 'rgb(255, 0, 0)'
const GREEN = 'rgb(0, 128, 0)'

function usePage(
  browserType: BrowserType,
  func: (page: Page) => Promise<void>,
): Promise<void> {
  return useBrowser({ browserType })(async browser => {
    await func(await browser.newPage())
  })
}

/** Opens a page with this html, and gives its element body from a snapshot */
async function getBody(
  page: Page,
  html: string,
  args?: GetAllElementsArgs,
): Promise<PageElement> {
  await page.setContent(html)
  const root = await page.evaluate(getAllElements, args ?? {})
  return root.childs!.at(-1)!
}

/** Gives the element with everything inside it, but without the styles, and without the parts that are null */
function getStructure({ tag, classes, attrs, childs }: PageElement): object {
  return {
    tag,
    ...(classes && { classes }),
    ...(attrs && { attrs }),
    ...(childs && { childs: childs.map(getStructure) }),
  }
}

describe('getAllElements', () => {
  for (const browserType of [chromium, firefox, webkit]) {
    it(`takes the elements with their classes, attributes, and selectors in ${browserType.name()}`, async () => {
      await usePage(browserType, async page => {
        const body = await getBody(
          page,
          `<main id="m" class="a b" data-X="1" title="">text
            <form id="f"><input name="id"></form>
            <svg viewBox="0 0 1 1"><g class="c"></g></svg>
            <iframe srcdoc="<p></p>"></iframe>
            <div><template shadowrootmode="open"><p></p></template><b></b></div>
          </main>`,
        )
        expect(getStructure(body)).toEqual({
          tag: 'body',
          childs: [
            {
              tag: 'main',
              classes: ['a', 'b'],
              attrs: { id: 'm', 'data-x': '1', title: '' },
              childs: [
                {
                  tag: 'form',
                  attrs: { id: 'f' },
                  childs: [{ tag: 'input', attrs: { name: 'id' } }],
                },
                {
                  tag: 'svg',
                  attrs: { viewbox: '0 0 1 1' },
                  childs: [{ tag: 'g', classes: ['c'] }],
                },
                { tag: 'iframe', attrs: { srcdoc: '<p></p>' } },
                { tag: 'div', childs: [{ tag: 'b' }] },
              ],
            },
          ],
        })
        const [form, svg] = body.childs![0].childs!
        expect(form.selector).toBe('html > body > main#m.a.b > form#f')
        expect(svg.childs![0].selector).toBe(
          'html > body > main#m.a.b > svg > g.c',
        )
      })
    })

    it(`takes the styles that differ from the default ones in ${browserType.name()}`, async () => {
      await usePage(browserType, async page => {
        const { style: defaultStyle } = await page.evaluate(getAllElements, {})
        const rootEmpty = await page.evaluate(getAllElements, { defaultStyle })
        expect(rootEmpty.style).toBeNull()

        await page.setContent(`<title>t</title><style>
          :root { --color: red }
          p { opacity: 0.5 }
          p::before { content: "a"; color: ${RED} }
          b::after { content: ""; color: ${GREEN} }
        </style><p></p><b></b>`)
        const root = await page.evaluate(getAllElements, { defaultStyle })
        const [head, body] = root.childs!
        expect(head.style).toBeNull()
        expect(head.childs!.map(o => o.style)).toEqual([null, null])

        const [style1, style2] = body.childs!.map(o => o.style!)
        expect(style1._).toMatchObject({ opacity: '0.5' })
        expect(style1._).not.toHaveProperty('visibility')
        expect(style1._).not.toHaveProperty('--color')
        expect(style1.before).toMatchObject({ content: '"a"', color: RED })
        expect(style1.before).not.toHaveProperty('visibility')
        expect(style1.after).toBeNull()
        expect(style2.before).toBeNull()
        expect(style2.after).toMatchObject({ content: '""', color: GREEN })
      })
    })
  }

  it('applies the filters', async () => {
    await usePage(chromium, async page => {
      async function getElement(html: string, filters: GetAllElementsFilters) {
        const body = await getBody(page, html, { filters })
        return body.childs![0]
      }

      const html =
        '<p id="gen-1" class="gen-2 gen-3 a" title="gen-4" style="opacity: 0.5"></p>'
      const attrs = {
        id: 'gen-1',
        title: 'gen-4',
        style: 'opacity: 0.5',
      }
      const selector = 'html > body > p#gen-1.gen-2.gen-3.a'
      const classes = ['gen-2', 'gen-3', 'a']
      expect(await getElement(html, {})).toMatchObject({
        selector,
        classes,
        attrs,
        style: { _: { opacity: '0.5' } },
      })

      // The flag g must not make a pattern skip every second match
      for (const pattern of [/^gen-/u, /^gen-/gu]) {
        expect(
          await getElement(html, { excludeClasses: pattern }),
        ).toMatchObject({ selector, classes: ['a'], attrs })
        expect(
          await getElement(html, { excludeSelectorClasses: pattern }),
        ).toMatchObject({ selector: 'html > body > p#gen-1.a', classes, attrs })
        expect(
          await getElement(html, { excludeSelectorIds: pattern }),
        ).toMatchObject({
          selector: 'html > body > p.gen-2.gen-3.a',
          classes,
          attrs,
        })
        expect((await getElement(html, { excludeIds: pattern })).attrs).toEqual(
          { title: 'gen-4', style: 'opacity: 0.5' },
        )
      }

      expect(
        (await getElement(html, { excludeClasses: /-3$/u })).classes,
      ).toEqual(['gen-2', 'a'])
      // The pattern looks at the id of the page, not at the one that fixAttrs makes of it
      expect(
        (
          await getElement(html, {
            excludeIds: /^gen-/u,
            fixAttrs: [{ name: /^id$/u, search: /^gen-/u, replace: '' }],
          })
        ).attrs,
      ).not.toHaveProperty('id')

      expect(
        (await getElement(html, { excludeAttrs: ['id', 'style'] })).attrs,
      ).toEqual({ title: 'gen-4' })
      expect(
        (await getElement(html, { excludeStyles: ['opacity'] })).style!._,
      ).not.toHaveProperty('opacity')

      expect(
        (
          await getElement(html, {
            fixAttrs: [
              { name: /^t/gu, search: /\d/u, replace: 'N' },
              { name: /^(?:title|id)$/gu, search: /gen/u, replace: 'x' },
            ],
          })
        ).attrs,
      ).toEqual({ ...attrs, id: 'x-1', title: 'x-N' })
      expect(
        (
          await getElement(html, {
            fixStyles: [{ name: /^opacity$/u, search: /5/u, replace: '6' }],
          })
        ).style!._,
      ).toMatchObject({ opacity: '0.6' })
      expect(
        await getElement('<x-12></x-12>', {
          fixTags: [
            { search: /\d/gu, replace: 'N' },
            { search: /^x/u, replace: 'y' },
          ],
        }),
      ).toMatchObject({ tag: 'y-NN', selector: 'html > body > y-NN' })
    })
  })

  it('leaves out the elements of excludeSelectors with everything inside them', async () => {
    await usePage(chromium, async page => {
      const filters = { excludeSelectors: ['.a', 'body > b'] }
      const body = await getBody(
        page,
        '<p class="a"><i></i></p><b></b><p><b></b><i class="a"></i></p><p><i class="a"></i></p>',
        { filters },
      )
      expect(getStructure(body)).toEqual({
        tag: 'body',
        childs: [{ tag: 'p', childs: [{ tag: 'b' }] }, { tag: 'p' }],
      })
      await expect(
        page.evaluate(getAllElements, {
          filters: { excludeSelectors: ['html'] },
        }),
      ).rejects.toThrow(
        '[test][getAllElements] The root element is left out by excludeSelectors',
      )
    })
  })

  it('keeps only what it has in common with shouldEqualResult', async () => {
    await usePage(chromium, async page => {
      await page.setContent(`<style>
          .before::before { content: "a"; color: ${RED} }
          .green::before { color: ${GREEN} }
        </style>
        <p class="a x1 before" title="t" data-v="1" style="opacity: 0.5; order: 1"></p>
        <p class="before"></p><p></p><b><i></i></b><u></u>`)
      const previous = await page.evaluate(getAllElements, {})
      // Without a change, everything is in common
      expect(
        await page.evaluate(getAllElements, { shouldEqualResult: previous }),
      ).toEqual(previous)

      await page.evaluate(() => {
        const [p1, p2, p3, b] = document.body.children
        p1.className = 'x2 a before green'
        p1.setAttribute('data-v', '2')
        p1.setAttribute('lang', 'en')
        p1.setAttribute('style', 'opacity: 0.5; order: 2')
        p2.className = ''
        p3.className = 'before'
        // The element u in place of b does not fit, so the search for b goes on with the next element
        b.before(document.createElement('u'))
        document.body.append(document.createElement('s'))
      })
      const root = await page.evaluate(getAllElements, {
        shouldEqualResult: previous,
      })
      const body = root.childs![1]
      expect(body.childs!.map(o => o.tag)).toEqual(['p', 'p', 'p', 'b', 'u'])
      const [p1, p2, p3, b] = body.childs!
      expect(p1.classes).toEqual(['a', 'before'])
      expect(p1.attrs).toEqual({ title: 't' })
      expect(p1.style!._).toMatchObject({ opacity: '0.5' })
      expect(p1.style!._).not.toHaveProperty('order')
      expect(p1.style!.before).toMatchObject({ content: '"a"' })
      expect(p1.style!.before).not.toHaveProperty('color')
      expect(p2.classes).toBeNull()
      expect(p2.style!.before).toBeNull()
      expect(p3.style!.before).toBeNull()
      expect(b.childs!.map(o => o.tag)).toEqual(['i'])

      // An element that had no style before
      await page.goto('about:blank')
      const { style: defaultStyle } = await page.evaluate(getAllElements, {})
      const shouldEqualResult = await page.evaluate(getAllElements, {
        defaultStyle,
      })
      expect(shouldEqualResult.style).toBeNull()
      await page.evaluate(() => {
        document.documentElement.style.opacity = '0.5'
      })
      const rootStyled = await page.evaluate(getAllElements, {
        defaultStyle,
        shouldEqualResult,
      })
      expect(rootStyled.style).toBeNull()
    })
  })
})
