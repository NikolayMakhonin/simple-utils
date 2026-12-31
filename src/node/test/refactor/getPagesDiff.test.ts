import { describe, expect, it } from 'vitest'
import { getPagesDiff } from './getPagesDiff'
import type { PageElementDiff } from './types'

describe('getPagesDiff', () => {
  function createElement(
    selector: string,
    parts?: PageElementDiff,
  ): PageElementDiff {
    return { tag: selector.split(' > ').at(-1), selector, ...parts }
  }

  function createHtml(...childsOfBody: PageElementDiff[]): PageElementDiff {
    return createElement('html', {
      childs: [
        createElement('html > head'),
        createElement('html > body', { childs: childsOfBody }),
      ],
    })
  }

  /** Compares two snapshots of one state. With null, no difference is expected */
  function test(
    elementOld: PageElementDiff,
    elementNew: PageElementDiff,
    expected: object | null,
  ) {
    expect(
      getPagesDiff(
        { test: { url: { state: elementOld } } },
        { test: { url: { state: elementNew } } },
      ),
    ).toEqual(expected && { test: { url: { state: expected } } })
  }

  const elem = createElement('html > body > p', { attrs: { title: 'a' } })
  const elemChanged = { ...elem, attrs: { title: 'b' } }
  const elemDiff = {
    selector: elem.selector,
    attrs: { title: { '-': 'a', '+': 'b' } },
  }

  it('gives null for equal snapshots, whatever their selectors are', () => {
    test(createHtml(elem), createHtml(elem), null)
    test(
      createHtml(elem),
      createHtml({ ...elem, selector: 'html > body.a > p' }),
      null,
    )
    test({ ...elem, classes: undefined, childs: [] }, elem, null)
  })

  it('begins with the only element that has changed', () => {
    test(createHtml(elem), createHtml(elemChanged), elemDiff)
  })

  it('names the element that holds several changed ones', () => {
    test(
      createHtml(elem, elem, elem),
      createHtml(elemChanged, elem, elemChanged),
      {
        selector: 'html > body',
        childs: [elemDiff, elemDiff],
      },
    )
  })

  it('gives the changes of an element beside those of its child', () => {
    const body = createElement('html > body', { childs: [elem] })
    test(
      body,
      {
        ...body,
        selector: 'html > body.x',
        classes: ['x'],
        childs: [elemChanged],
      },
      {
        selector: 'html > body.x',
        classes: { '-': undefined, '+': ['x'] },
        childs: [elemDiff],
      },
    )
  })

  it('gives only the selector of an element that one snapshot does not have', () => {
    test(createHtml(elem), createHtml(elem, elem), { '+': elem.selector })
    test(createHtml(elem, elem), createHtml(elem), { '-': elem.selector })
  })

  it('compares attributes that have the name of a part of an element', () => {
    for (const name of ['selector', 'childs', 'tag', 'attrs']) {
      test(
        { ...elem, attrs: { [name]: 'a' } },
        { ...elem, attrs: { [name]: 'b' } },
        { selector: elem.selector, attrs: { [name]: { '-': 'a', '+': 'b' } } },
      )
    }
  })

  it('compares the differences of a pseudo-state', () => {
    const hover = { selector: 'html > body > p', classes: ['a'] }
    test({ childs: [{}, hover] }, { childs: [{}, hover] }, null)
    test(
      { childs: [{}, {}, hover] },
      { childs: [{}, {}] },
      {
        selector: hover.selector,
        classes: { '-': ['a'], '+': undefined },
      },
    )
    // The number of the children has changed, but none of these children has a difference
    test({ classes: ['a'], childs: [{}] }, { classes: ['a'] }, null)
    test({ classes: ['a'] }, { classes: ['a'], childs: [{}] }, null)
  })

  describe('several tests, pages, and states', () => {
    const page = { state: createHtml(elem) }
    const pageChanged = { state: createHtml(elemChanged) }

    it('gives the differences under their keys, also for the test id selector', () => {
      for (const testId of ['test', 'selector', 'constructor']) {
        expect(
          getPagesDiff(
            { [testId]: { a: page, b: page }, other: { a: page } },
            { [testId]: { a: page, b: pageChanged }, other: { a: page } },
          ),
        ).toEqual({ [testId]: { b: { state: elemDiff } } })
      }
    })

    it('names the tests, pages, and states that only one result has', () => {
      const states = { ...page, 'state:hover': { classes: ['a'] } }
      expect(
        getPagesDiff(
          {
            test1: { a: page },
            test2: { a: page, b: page },
            test3: { a: page },
          },
          { test2: { a: page, c: page }, test3: { a: states } },
        ),
      ).toEqual({
        test1: { a: { state: { '-': 'html' } } },
        test2: { b: { state: { '-': 'html' } }, c: { state: { '+': 'html' } } },
        test3: {
          a: { 'state:hover': { classes: { '-': undefined, '+': ['a'] } } },
        },
      })
    })

    it('with checkExistUrlsOnly, compares only the pages that both results have', () => {
      const pagesOld = { test1: { a: page }, test2: { a: page, b: page } }
      const pagesNew = { test2: { a: page, c: page }, test3: { a: page } }
      expect(getPagesDiff(pagesOld, pagesNew, true)).toBeNull()
      expect(getPagesDiff(pagesNew, pagesOld, true)).toBeNull()
      expect(
        getPagesDiff(pagesOld, { test2: { a: pageChanged } }, true),
      ).toEqual({ test2: { a: { state: elemDiff } } })
    })
  })
})
