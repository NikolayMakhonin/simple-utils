import { describe, expect, it } from 'vitest'
import { applyExcludeFilters } from './applyExcludeFilters'
import type { TElementDiff, TGetAllElementsFilters } from './types'

describe('applyExcludeFilters', () => {
  /** Applies the filters to a result with two states. The other state shows that only the element itself changes */
  function test(
    filters: TGetAllElementsFilters,
    element: TElementDiff,
    expected: TElementDiff | undefined,
  ) {
    const other = { tag: 'html', selector: 'html' }
    const pages = { test: { url: { state: element, other } } }
    expect(applyExcludeFilters(pages, filters)).toEqual({
      test: { url: { ...(expected && { state: expected }), other } },
    })
  }

  const element: TElementDiff = {
    tag: 'div',
    selector: 'div#gen-1.gen-2.a',
    classes: ['gen-2', 'a'],
    attrs: { id: 'gen-1', name: 'gen-1', title: 't' },
    style: { _: { color: 'red', opacity: '1' }, before: { color: 'red' } },
  }

  it('each filter leaves out its part and nothing else', () => {
    test({}, element, element)
    test({ excludeClasses: /^gen-/u }, element, { ...element, classes: ['a'] })
    test({ excludeClasses: /-2$/u }, element, { ...element, classes: ['a'] })
    test({ excludeAttrs: ['title', 'name'] }, element, {
      ...element,
      attrs: { id: 'gen-1' },
    })
    test({ excludeIds: /^gen-/u }, element, {
      ...element,
      attrs: { name: 'gen-1', title: 't' },
    })
    test({ excludeIds: /^t/u }, element, element)
    test({ excludeStyles: ['color'] }, element, {
      ...element,
      style: { _: { opacity: '1' } },
    })
  })

  it('a whole element stays, also if all its parts are left out', () => {
    const { tag, selector } = element
    test(
      {
        excludeClasses: /./u,
        excludeAttrs: ['id', 'name', 'title'],
        excludeStyles: ['color', 'opacity'],
      },
      element,
      { tag, selector },
    )
  })

  it('childs', () => {
    test(
      { excludeClasses: /^gen-/u },
      { tag: 'body', childs: [{ tag: 'p', childs: [element] }, element] },
      {
        tag: 'body',
        childs: [
          { tag: 'p', childs: [{ ...element, classes: ['a'] }] },
          { ...element, classes: ['a'] },
        ],
      },
    )
  })

  it('a difference that has nothing left is missing', () => {
    const diff: TElementDiff = {
      selector: 'html > body > div',
      style: { _: { opacity: '0.5' } },
    }
    const filters = { excludeStyles: ['opacity'] }
    test(filters, diff, undefined)
    test(filters, { selector: 'html', childs: [{}, diff] }, undefined)
    // The other children keep their indexes
    const diffColor = { ...diff, style: { _: { color: 'red' } } }
    test(
      filters,
      { selector: 'html', childs: [diff, {}, diffColor] },
      { selector: 'html', childs: [{}, {}, diffColor] },
    )
  })

  it('a pattern with the flag g finds every match', () => {
    const classes = ['gen-1', 'gen-2', 'gen-3', 'a']
    test({ excludeClasses: /^gen-/gu }, { classes }, { classes: ['a'] })
  })
})
