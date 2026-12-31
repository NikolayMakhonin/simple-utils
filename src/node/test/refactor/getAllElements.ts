import type {
  PageElement,
  FixPattern,
  GetAllElementsArgs,
  PageElementStyle,
} from './types'

/**
 * Takes a snapshot of the document of a page: the root element with everything inside it, except the contents of frames
 * and shadow roots. It runs in the page, as the argument of `page.evaluate` of Playwright
 */
// eslint-disable-next-line max-lines-per-function -- The page gets only the text of this function, so everything that it calls has to be declared inside it
export function getAllElements({
  filters,
  defaultStyle,
  shouldEqualResult,
}: GetAllElementsArgs): PageElement {
  const excludedElements = new Set(
    filters?.excludeSelectors?.flatMap(o => [...document.querySelectorAll(o)]),
  )

  // All elements have the same names of styles, about 400, so they are read only once. To read them for each of 506
  // elements took 0.3 to 0.6 s more (Chromium of Playwright 1.57).
  // Custom properties, such as --color, are left out. Every element inherits those of the page, so each element of the
  // snapshot would hold all of them. The styles that use them show their changes
  const styleNames = [...getComputedStyle(document.documentElement)].filter(
    o => !o.startsWith('--') && !filters?.excludeStyles?.includes(o),
  )

  function isMatch(pattern: null | undefined | RegExp, text: string): boolean {
    // The method test would begin where its last match has ended, if the pattern has the flag g
    return pattern != null && text.search(pattern) >= 0
  }

  function fixValue(
    name: string,
    value: string,
    patterns: null | undefined | FixPattern[],
  ): string {
    let result = value
    patterns?.forEach(o => {
      if (isMatch(o.name, name)) {
        result = result.replace(o.search, o.replace)
      }
    })
    return result
  }

  // The parameter previous of the functions below is the same element in shouldEqualResult, or its values. With it, a
  // function gives only what both have in common

  function getValues(
    computedStyle: CSSStyleDeclaration,
    previous: null | undefined | Record<string, string>,
  ): Record<string, string> | null {
    const values: Record<string, string> = {}
    styleNames.forEach(name => {
      const value = fixValue(
        name,
        computedStyle.getPropertyValue(name),
        filters?.fixStyles,
      )
      if (
        value !== defaultStyle?._?.[name] &&
        (!previous || value === previous[name])
      ) {
        values[name] = value
      }
    })
    return Object.keys(values).length > 0 ? values : null
  }

  function getPseudoValues(
    elem: Element,
    name: 'before' | 'after',
    previous: null | undefined | PageElement,
  ): Record<string, string> | null {
    const computedStyle = getComputedStyle(elem, `::${name}`)
    const { content } = computedStyle
    const previousValues = previous?.style?.[name]
    // An element without this pseudo-element has styles for it too, but nobody sees them
    return content === 'none' ||
      content === 'normal' ||
      (previous && !previousValues)
      ? null
      : getValues(computedStyle, previousValues)
  }

  function getStyle(
    elem: Element,
    previous: null | undefined | PageElement,
  ): PageElementStyle | null {
    const style = {
      _: getValues(
        getComputedStyle(elem),
        previous && (previous.style?._ ?? {}),
      ),
      before: getPseudoValues(elem, 'before', previous),
      after: getPseudoValues(elem, 'after', previous),
    }
    return (style._ ?? style.before ?? style.after) ? style : null
  }

  function getAttrs(
    elem: Element,
    previous: null | undefined | PageElement,
  ): Record<string, string> | null {
    const attrs: Record<string, string> = {}
    for (const attr of elem.attributes) {
      const name = attr.name.toLowerCase()
      const value = fixValue(name, attr.value, filters?.fixAttrs)
      if (
        !isAttrExcluded(name, attr.value) &&
        (!previous || value === previous.attrs?.[name])
      ) {
        attrs[name] = value
      }
    }
    return Object.keys(attrs).length > 0 ? attrs : null
  }

  function isAttrExcluded(name: string, value: string): boolean {
    return (
      name === 'class' ||
      !!filters?.excludeAttrs?.includes(name) ||
      (name === 'id' && isMatch(filters?.excludeIds, value))
    )
  }

  function getClasses(
    elem: Element,
    previous: null | undefined | PageElement,
  ): string[] | null {
    const classes = [...elem.classList].filter(
      o =>
        !isMatch(filters?.excludeClasses, o) &&
        (!previous || previous.classes?.includes(o)),
    )
    return classes.length > 0 ? classes : null
  }

  function getSelector(
    elem: Element,
    tag: string,
    parentSelector: string,
  ): string {
    // For a form with an input whose name is id, elem.id would be this input
    const id = elem.getAttribute('id')
    const names = [
      tag,
      id && !isMatch(filters?.excludeSelectorIds, id) ? `#${id}` : '',
      ...[...elem.classList]
        .filter(o => !isMatch(filters?.excludeSelectorClasses, o))
        .map(o => `.${o}`),
    ]
    return [parentSelector, names.join('')].filter(o => o).join(' > ')
  }

  /** Gives null if the filters leave the element out, or if previous has another tag, so that it is another element */
  function getElement(
    elem: Element,
    parentSelector: string,
    hasStyle: boolean,
    previous: null | undefined | PageElement,
  ): PageElement | null {
    let tag = elem.tagName.toLowerCase()
    const isStyled = hasStyle && tag !== 'head'
    filters?.fixTags?.forEach(o => {
      tag = tag.replace(o.search, o.replace)
    })
    if (excludedElements.has(elem) || (previous && previous.tag !== tag)) {
      return null
    }
    const selector = getSelector(elem, tag, parentSelector)
    return {
      tag,
      selector,
      classes: getClasses(elem, previous),
      attrs: getAttrs(elem, previous),
      style: isStyled ? getStyle(elem, previous) : null,
      childs: getChilds(elem, selector, isStyled, previous),
    }
  }

  function getChilds(
    parent: Element,
    selector: string,
    hasStyle: boolean,
    previous: null | undefined | PageElement,
  ): PageElement[] | null {
    const childs: PageElement[] = []
    for (const elem of parent.children) {
      const previousChild = previous?.childs?.[childs.length]
      if (previous && !previousChild) {
        break
      }
      const child = getElement(elem, selector, hasStyle, previousChild)
      if (child) {
        childs.push(child)
      }
    }
    return childs.length > 0 ? childs : null
  }

  const root = getElement(document.documentElement, '', true, shouldEqualResult)
  if (!root) {
    throw new Error(
      '[test][getAllElements] The root element is left out by excludeSelectors, or has another tag than in shouldEqualResult',
    )
  }
  return root
}
