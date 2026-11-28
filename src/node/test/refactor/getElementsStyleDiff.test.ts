import { describe, it, expect } from 'vitest'
import { getElementsStyleDiff } from './getElementsStyleDiff'
import type { TElement } from './types'

describe('getElementsStyleDiff', () => {
  function element(attrs: TElement['attrs']): TElement {
    return {
      tag: 'div',
      selector: 'div',
      classes: [],
      attrs,
      style: null,
      childs: null,
    }
  }

  function test(
    attrsBase: TElement['attrs'],
    attrsState: TElement['attrs'],
    expected: TElement['attrs'],
  ) {
    expect(
      getElementsStyleDiff(element(attrsBase), element(attrsState))?.attrs,
    ).toEqual(expected)
  }

  it('attrs', () => {
    test(null, null, undefined)
    test({ href: 'a' }, { href: 'a' }, undefined)
    test(null, { href: 'a' }, { href: 'a' })
    test({ href: 'a' }, { href: 'b' }, { href: 'b' })
    test({ href: 'a' }, { title: 't' }, { href: '', title: 't' })
    test({ href: 'a' }, null, { href: '' })
  })
})
