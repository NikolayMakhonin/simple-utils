import * as fs from 'fs'
import { chromium, type Page } from 'playwright'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useBrowser } from '../e2e/test/useBrowser'
import {
  createPagesElementsChangesTest,
  type PagesElementsChangesTestOptions,
} from './createPagesElementsChangesTest'
import { loadJson } from './loadJson'
import type {
  PagesElementsChangesHandlePage,
  PagesElementsChangesTest,
  PageElementDiff,
} from './types'

const DIR = `-tmp/-test/createPagesElementsChangesTest/${process.pid}`
const FILE_ACTUAL = `${DIR}/actual.json`
const FILE_EXPECTED = `${DIR}/expected.json`
const FILE_DIFF = `${DIR}/diff.json`
const URL_PAGE = new URL('http://localhost/page')
const ERROR_DIFF =
  '[test][createPagesElementsChangesTest][end] the pages differ from the expected result'
const ERROR_INIT =
  '[test][createPagesElementsChangesTest] init should be called before handlePage and end'

function usePage(func: (page: Page) => Promise<void>): Promise<void> {
  return useBrowser({ browserType: chromium })(async browser => {
    await func(await browser.newPage())
  })
}

function createTest(
  options?: Partial<PagesElementsChangesTestOptions>,
): PagesElementsChangesTest {
  return createPagesElementsChangesTest({
    actualResultFile: FILE_ACTUAL,
    expectedResultFile: FILE_EXPECTED,
    diffResultFile: FILE_DIFF,
    ...options,
  })
}

/** Passes the page to the test as it is now */
function handlePage(
  test: PagesElementsChangesTest,
  page: Page,
  args?: Partial<Parameters<PagesElementsChangesHandlePage>[0]>,
): Promise<void> {
  return test.handlePage({
    page,
    testId: 'test',
    url: URL_PAGE,
    stateId: 'state',
    ...args,
  })
}

/** Runs a whole test for a page with this html, and gives the snapshots of the states of the page */
async function runTest(
  page: Page,
  html: string,
  options?: Partial<PagesElementsChangesTestOptions>,
): Promise<Record<string, PageElementDiff>> {
  const test = createTest(options)
  await test.init(page)
  await page.setContent(html)
  await handlePage(test, page)
  const pages = await test.end()
  return pages.test[URL_PAGE.href]
}

/** Gives the states of the page that differ, from the file that end has written */
async function loadDiffStates(): Promise<Record<string, unknown>> {
  type Diff = { test: Record<string, Record<string, unknown>> }
  const diff = (await loadJson(FILE_DIFF)) as Diff
  return diff.test[URL_PAGE.href]
}

/** Gives the first child of the element body */
function getFirst(root: PageElementDiff): PageElementDiff {
  return root.childs![1].childs![0]
}

describe('createPagesElementsChangesTest', () => {
  beforeEach(async () => {
    await fs.promises.rm(DIR, { recursive: true, force: true })
  })

  afterEach(async () => {
    await fs.promises.rm(DIR, { recursive: true, force: true })
  })

  it('the first run writes the expected result, and the next ones compare with it', async () => {
    await usePage(async page => {
      const states = await runTest(page, '<div title="a"></div>')
      const expected: unknown = await loadJson(FILE_EXPECTED)
      expect(expected).toEqual({ test: { [URL_PAGE.href]: states } })
      expect(await loadJson(FILE_DIFF)).toBeNull()

      await expect(runTest(page, '<div title="b"></div>')).rejects.toThrow(
        ERROR_DIFF,
      )
      expect(await loadJson(FILE_EXPECTED)).toEqual(expected)
      expect(await loadJson(FILE_DIFF)).toEqual({
        test: {
          [URL_PAGE.href]: {
            state: {
              selector: 'html > body > div',
              attrs: { title: { '-': 'a', '+': 'b' } },
            },
          },
        },
      })
      const actual = (await loadJson(FILE_ACTUAL)) as Record<
        string,
        Record<string, typeof states>
      >
      expect(getFirst(actual.test[URL_PAGE.href].state).attrs).toEqual({
        title: 'b',
      })

      await runTest(page, '<div title="a"></div>')
      expect(await loadJson(FILE_DIFF)).toEqual({})
      expect(await loadJson(FILE_ACTUAL)).toBeNull()
    })
  })

  it('handlePage and end reject without init, and the expected result stays as it is', async () => {
    await usePage(async page => {
      await runTest(page, '<div></div>')
      const expected: unknown = await loadJson(FILE_EXPECTED)
      const test = createTest()
      await expect(handlePage(test, page)).rejects.toThrow(ERROR_INIT)
      await expect(test.end()).rejects.toThrow(ERROR_INIT)
      expect(await loadJson(FILE_EXPECTED)).toEqual(expected)
    })
  })

  it('handlePage stops the animations, but the snapshots hold nothing that it has added to the page', async () => {
    await usePage(async page => {
      const test = createTest()
      await test.init(page)
      await page.setContent(`<style>
          @keyframes a { to { opacity: 0 } }
          div { animation: a 1s infinite; transition: opacity 2s 3s }
        </style><div></div>`)
      for (const stateId of ['a', 'b', 'c']) {
        await handlePage(test, page, { stateId })
      }
      const { a, b, c } = (await test.end()).test[URL_PAGE.href]
      expect(b).toEqual(a)
      expect(c).toEqual(a)
      expect(a.childs![0].childs!.map(o => o.tag)).toEqual(['style'])

      const style = getFirst(a).style!._
      expect(style).toMatchObject({
        'animation-duration': '1s',
        'transition-delay': '3s',
        'transition-duration': '2s',
      })
      expect(style).not.toHaveProperty('animation-name')
      expect(style).not.toHaveProperty('transition-property')
    })
  })

  it('handlePage adds its style sheet to the page only if the page does not have it', async () => {
    await usePage(async page => {
      function getSheetsCount() {
        return page.evaluate(() => document.adoptedStyleSheets.length)
      }
      const test = createTest()
      await test.init(page)
      await page.setContent('<div></div>')
      await page.evaluate(() => {
        document.adoptedStyleSheets = [new CSSStyleSheet()]
      })
      for (const stateId of ['a', 'b', 'c']) {
        await handlePage(test, page, { stateId })
        expect(await getSheetsCount()).toBe(2)
      }
      await page.evaluate(() => {
        document.adoptedStyleSheets = []
      })
      await handlePage(test, page, { stateId: 'd' })
      expect(await getSheetsCount()).toBe(1)
    })
  })

  it('handlePage brings transitions and animations that run already to their end', async () => {
    await usePage(async page => {
      const test = createTest()
      await test.init(page)
      await page.setContent('<p></p><p></p><p></p>')
      await page.evaluate(() => {
        const [elem1, elem2, elem3] = document.querySelectorAll('p')
        elem1.style.transition = 'opacity 10s'
        // Without a layout before the change, the browser starts no transition
        elem1.getBoundingClientRect()
        elem1.style.opacity = '0'
        elem2.animate(
          { opacity: [1, 0] },
          { duration: 10_000, fill: 'forwards' },
        )
        // It has no end, so the element shows its own styles
        elem3.animate(
          { opacity: [0.5, 0] },
          { duration: 10_000, iterations: Infinity },
        )
      })
      await handlePage(test, page)
      const { state } = (await test.end()).test[URL_PAGE.href]
      expect(state.childs![1].childs!.map(o => o.style?._?.opacity)).toEqual([
        '0',
        '0',
        undefined,
      ])
    })
  })

  it('transform changes the snapshots once, also if end is called again', async () => {
    await usePage(async page => {
      const test = createTest({
        transform: (value, key) =>
          key === 'title' ? `${String(value)}!` : (value as unknown),
      })
      await test.init(page)
      await page.setContent('<div title="a"></div>')
      await handlePage(test, page)
      const pages = await test.end()
      expect(getFirst(pages.test[URL_PAGE.href].state).attrs).toEqual({
        title: 'a!',
      })
      expect(await test.end()).toEqual(pages)
    })
  })

  it('transform and the filters that exclude are also applied to the expected result', async () => {
    await usePage(async page => {
      function createHtml(value: number) {
        return `<style>
            div:hover { opacity: 0.${value} }
          </style><div id="gen-${value}" class="gen-${value} a" data-v="${value}" title="v${value}"></div>`
      }
      const pseudoStates = [{ states: [] }, { states: ['hover'] }]
      const options: Partial<PagesElementsChangesTestOptions> = {
        pseudoStates,
        filters: {
          excludeIds: /^gen-/u,
          excludeClasses: /^gen-/u,
          excludeAttrs: ['data-v'],
          excludeStyles: ['opacity'],
        },
        transform: (value, key) => (key === 'title' ? 'v' : (value as unknown)),
      }
      await runTest(page, createHtml(1), { pseudoStates })
      await expect(
        runTest(page, createHtml(2), { pseudoStates }),
      ).rejects.toThrow(ERROR_DIFF)
      const states = await runTest(page, createHtml(2), options)
      expect(Object.keys(states)).toEqual(['state'])
      expect(getFirst(states.state)).toMatchObject({
        classes: ['a'],
        attrs: { title: 'v' },
      })
    })
  })

  it('the filters of handlePage take the place of those of the test, also in the expected result', async () => {
    await usePage(async page => {
      /** Takes a snapshot with the filters of the test, and one with filters of its own */
      async function run(
        html: string,
        attrsTest: string[],
        attrsPage: string[],
      ) {
        const test = createTest({ filters: { excludeAttrs: attrsTest } })
        await test.init(page)
        await page.setContent(html)
        await handlePage(test, page, { stateId: 'test' })
        await handlePage(test, page, {
          stateId: 'page',
          filters: { excludeAttrs: attrsPage },
        })
        const states = (await test.end()).test[URL_PAGE.href]
        return [getFirst(states.test).attrs, getFirst(states.page).attrs]
      }

      const html = '<div title="a" lang="en" data-v="1"></div>'
      const expected = [
        { lang: 'en', 'data-v': '1' },
        { title: 'a', 'data-v': '1' },
      ]
      expect(await run(html, ['title'], ['lang'])).toEqual(expected)
      expect(await run(html, ['title'], ['lang'])).toEqual(expected)

      // A filter that is added later also fits the expected result
      const htmlData = '<div title="a" lang="en" data-v="2"></div>'
      expect(
        await run(htmlData, ['title', 'data-v'], ['lang', 'data-v']),
      ).toEqual([{ lang: 'en' }, { title: 'a' }])

      // Only the filters of handlePage let this change through
      const htmlTitle = '<div title="b" lang="en" data-v="1"></div>'
      await expect(run(htmlTitle, ['title'], ['lang'])).rejects.toThrow(
        ERROR_DIFF,
      )
      expect(Object.keys(await loadDiffStates())).toEqual(['page'])
    })
  })

  it('a style that only the filters of handlePage let through is left out where it has its default value', async () => {
    await usePage(async page => {
      const fixStyles = [
        { name: /^visibility$/u, search: /^visible$/u, replace: 'shown' },
      ]
      const test = createTest({
        filters: { excludeStyles: ['opacity'], fixStyles },
      })
      await test.init(page)
      await page.setContent('<p style="opacity: 0.5"></p>')
      await handlePage(test, page, { filters: { fixStyles } })
      const { state } = (await test.end()).test[URL_PAGE.href]
      const { _: style } = getFirst(state).style!
      expect(style).toMatchObject({ opacity: '0.5' })
      expect(style).not.toHaveProperty('visibility')
      expect(state.style?._ ?? {}).not.toHaveProperty('opacity')
    })
  })

  describe('pseudoStates', () => {
    const HTML = `<style>
        div { opacity: 0.1; transition: opacity 2s 3s }
        div:hover { opacity: 0.2 }
        div:focus { opacity: 0.3 }
      </style><div></div>`

    it('the first one gives a whole snapshot, and the others what differs from it', async () => {
      await usePage(async page => {
        const states = await runTest(page, HTML, {
          pseudoStates: [
            { states: [] },
            // It changes nothing in this page
            { states: ['active'] },
            { states: ['hover', 'focus'] },
            { states: ['hover'] },
          ],
        })
        expect(Object.keys(states)).toEqual([
          'state',
          'state:hover',
          'state:hover:focus',
        ])
        expect(states.state.tag).toBe('html')
        expect(getFirst(states.state).style!._).toMatchObject({
          opacity: '0.1',
        })
        expect(states['state:hover'].tag).toBeUndefined()
        expect(getFirst(states['state:hover'])).toEqual({
          selector: 'html > body > div',
          style: { _: { opacity: '0.2' } },
        })
        expect(getFirst(states['state:hover:focus']).style).toEqual({
          _: { opacity: '0.3' },
        })
        // No pseudo-class stays forced
        const opacity = await page.evaluate(
          () => getComputedStyle(document.querySelector('div')!).opacity,
        )
        expect(opacity).toBe('0.1')
      })
    })

    it('a state without pseudo-classes is read without those of the state before it', async () => {
      await usePage(async page => {
        const states = await runTest(page, HTML, {
          pseudoStates: [{ states: ['hover'] }, { states: [] }],
        })
        expect(getFirst(states['state:hover']).style!._).toMatchObject({
          opacity: '0.2',
        })
        expect(getFirst(states.state).style).toEqual({ _: { opacity: '0.1' } })
      })
    })

    it('an empty list gives one snapshot of the page as it is', async () => {
      await usePage(async page => {
        const states = await runTest(page, HTML, { pseudoStates: [] })
        expect(Object.keys(states)).toEqual(['state'])
        expect(getFirst(states.state).tag).toBe('div')
      })
    })

    it('the snapshot comes after the delay, and shows the end of an animation that has started in it', async () => {
      await usePage(async page => {
        const html = `<div></div><script>
            setTimeout(() => {
              const div = document.querySelector('div')
              div.title = 'late'
              div.animate({ opacity: [1, 0] }, { duration: 10000, fill: 'forwards' })
            }, 100)
          </script>`
        const pseudoStates = [{ states: [], delay: 300 }]
        const states = await runTest(page, html, { pseudoStates })
        const { attrs, style } = getFirst(states.state)
        expect(attrs).toEqual({ title: 'late' })
        expect(style!._).toMatchObject({ opacity: '0' })
      })
    })
  })

  it('calls of handlePage for the same state keep only what all of them have seen', async () => {
    await usePage(async page => {
      const test = createTest({
        pseudoStates: [{ states: [] }, { states: ['hover'] }],
      })
      await test.init(page)
      for (const value of [1, 2, 3]) {
        await page.setContent(`<style>
            div:hover { opacity: 0.5; order: ${value} }
          </style><div class="a gen-${value}" title="t" data-v="${value}"></div>`)
        await handlePage(test, page)
      }
      const states = (await test.end()).test[URL_PAGE.href]
      expect(getFirst(states.state)).toMatchObject({
        classes: ['a'],
        attrs: { title: 't' },
      })
      expect(getFirst(states['state:hover']).style).toMatchObject({
        _: { opacity: '0.5' },
      })
    })
  })

  it('calls of handlePage for the same state can run at the same time', async () => {
    await usePage(async page => {
      const test = createTest()
      await test.init(page)
      const pages = await Promise.all(
        [1, 2, 3].map(async value => {
          const pageValue = await page.context().browser()!.newPage()
          await pageValue.setContent(`<div class="a gen-${value}"></div>`)
          return pageValue
        }),
      )
      await Promise.all(pages.map(o => handlePage(test, o)))
      const { state } = (await test.end()).test[URL_PAGE.href]
      expect(getFirst(state).classes).toEqual(['a'])
    })
  })

  it('a testId can be the name of a property that every object has', async () => {
    await usePage(async page => {
      const test = createTest()
      await test.init(page)
      await page.setContent('<div></div>')
      await handlePage(test, page, { testId: 'constructor' })
      expect(Object.keys(await test.end())).toEqual(['constructor'])
    })
  })

  it('with checkExistUrlsOnly, end compares only the pages that both results have', async () => {
    await usePage(async page => {
      async function runPages(names: string[]) {
        const test = createTest()
        await test.init(page)
        await page.setContent('<div></div>')
        for (const name of names) {
          await handlePage(test, page, { url: new URL(name, URL_PAGE) })
        }
        return test
      }

      await (await runPages(['a', 'b'])).end()
      const test = await runPages(['b', 'c'])
      await expect(test.end()).rejects.toThrow(ERROR_DIFF)
      const pages = await test.end({ checkExistUrlsOnly: true })
      expect(Object.keys(pages.test)).toEqual([
        'http://localhost/b',
        'http://localhost/c',
      ])
    })
  })

  it('end writes the same file for the same snapshots, whatever the order of the calls of handlePage', async () => {
    await usePage(async page => {
      async function getFileText(stateIds: string[]) {
        // A file of its own for each order, because end writes the snapshots only if the file is missing
        const expectedResultFile = `${DIR}/expected-${stateIds.join('-')}.json`
        const test = createTest({ expectedResultFile })
        await test.init(page)
        await page.setContent('<div></div>')
        for (const stateId of stateIds) {
          await handlePage(test, page, { stateId })
        }
        await test.end()
        return await fs.promises.readFile(expectedResultFile, 'utf8')
      }

      const text = await getFileText(['a', 'b'])
      expect(await getFileText(['b', 'a'])).toBe(text)
    })
  })

  it('end rejects if it cannot remove the actual result for another reason than its absence', async () => {
    await usePage(async page => {
      await runTest(page, '<div></div>')
      // Node.js rejects every file operation on a path with a null byte
      const actualResultFile = `${DIR}/actual\0.json`
      await expect(
        runTest(page, '<div></div>', { actualResultFile }),
      ).rejects.toThrow('null bytes')
    })
  })
})
