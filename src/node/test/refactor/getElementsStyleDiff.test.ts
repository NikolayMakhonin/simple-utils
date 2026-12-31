import { describe, expect, it } from 'vitest'
import { getElementsStyleDiff } from './getElementsStyleDiff'
import type { PageElement, PageElementDiff } from './types'

describe('getElementsStyleDiff', () => {
  function createElement(parts: Partial<PageElement>): PageElement {
    return {
      tag: 'div',
      selector: 'div',
      classes: null,
      attrs: null,
      style: null,
      childs: null,
      ...parts,
    }
  }

  function createDiff(parts: PageElementDiff): PageElementDiff {
    return {
      selector: 'div',
      classes: null,
      attrs: null,
      style: null,
      childs: null,
      ...parts,
    }
  }

  /** Compares two elements with these parts. With null, no difference is expected */
  function test(
    base: Partial<PageElement>,
    state: Partial<PageElement>,
    expected: PageElementDiff | null,
  ) {
    expect(
      getElementsStyleDiff(createElement(base), createElement(state)),
    ).toEqual(expected && createDiff(expected))
  }

  it('classes', () => {
    test({ classes: ['a', 'b'] }, { classes: ['a', 'b'] }, null)
    test({ classes: null }, { classes: undefined }, null)
    test({ classes: ['a'] }, { classes: ['a', 'b'] }, { classes: ['a', 'b'] })
    test({ classes: null }, { classes: ['a'] }, { classes: ['a'] })
    test({ classes: ['a'] }, { classes: null }, { classes: [] })
  })

  it('attrs', () => {
    test({ attrs: null }, { attrs: null }, null)
    test({ attrs: { href: 'a' } }, { attrs: { href: 'a' } }, null)
    test({ attrs: null }, { attrs: { href: 'a' } }, { attrs: { href: 'a' } })
    test(
      { attrs: { href: 'a' } },
      { attrs: { href: 'b' } },
      { attrs: { href: 'b' } },
    )
    test(
      { attrs: { href: 'a' } },
      { attrs: { title: 't' } },
      { attrs: { href: '', title: 't' } },
    )
    test({ attrs: { href: 'a' } }, { attrs: null }, { attrs: { href: '' } })
    test({ attrs: { hidden: '' } }, { attrs: null }, { attrs: { hidden: '' } })
  })

  it('style', () => {
    const color = { color: 'red' }
    test({ style: { _: color } }, { style: { _: color } }, null)
    test({ style: null }, { style: { _: null } }, null)
    test(
      { style: { _: { color: 'red', opacity: '1' } } },
      { style: { _: { color: 'blue', opacity: '1' } } },
      { style: { _: { color: 'blue' }, before: null, after: null } },
    )
    test(
      { style: { _: color } },
      { style: { _: color, before: color } },
      { style: { _: null, before: color, after: null } },
    )
    test(
      { style: { _: color, after: color } },
      { style: { _: color } },
      { style: { _: null, before: null, after: { color: '' } } },
    )
  })

  it('childs', () => {
    const child1 = createElement({ selector: 'div > p' })
    const child2 = createElement({ selector: 'div > b', classes: ['a'] })
    test({ childs: [child1] }, { childs: [child1] }, null)
    test({ childs: null }, { childs: [] }, null)
    test(
      { childs: [child1, child2] },
      { childs: [child1, { ...child2, classes: ['b'] }] },
      { childs: [{}, createDiff({ selector: 'div > b', classes: ['b'] })] },
    )
    // A child that only one of the two has
    test(
      { childs: [child1] },
      { childs: [child1, child2] },
      { childs: [{}, child2] },
    )
    test(
      { childs: [child1, child2] },
      { childs: [child1] },
      { childs: [{}, { tag: '', selector: 'div > b' }] },
    )
    test({ childs: null }, { childs: [child1] }, { childs: [child1] })
    test(
      { childs: [child1] },
      { childs: null },
      { childs: [{ tag: '', selector: 'div > p' }] },
    )
  })

  it('an element with another tag is given whole', () => {
    const base = createElement({ attrs: { title: 't' } })
    const state = createElement({ tag: 'p', attrs: { title: 't' } })
    expect(getElementsStyleDiff(base, state)).toBe(state)
  })
})
