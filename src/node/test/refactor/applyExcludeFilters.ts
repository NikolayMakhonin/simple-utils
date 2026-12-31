import type { PageElementDiff, GetAllElementsFilters } from './types'

/**
 * Leaves out of the saved snapshots of a page what excludeAttrs, excludeIds, excludeClasses, and excludeStyles leave
 * out of new ones. So snapshots that were saved before such a filter was added still fit the new ones.
 * Only the snapshots under the keys stateKeys change
 */
export function applyExcludeFilters(
  states: Record<string, PageElementDiff>,
  stateKeys: string[],
  filters: GetAllElementsFilters,
): Record<string, PageElementDiff> {
  const result = mapValues(states, (element, key) =>
    stateKeys.includes(key) ? filterElement(element, filters) : element,
  )
  return result ?? {}
}

/** Gives undefined for a difference that has nothing left */
function filterElement(
  element: PageElementDiff,
  filters: GetAllElementsFilters,
): PageElementDiff | undefined {
  const classes = filterClasses(element.classes, filters)
  const attrs = filterAttrs(element.attrs, filters)
  const style = filterStyle(element.style, filters)
  const childs = filterChilds(element.childs, filters)
  // A whole element has a tag, while a difference has none
  return element.tag != null || (classes ?? attrs ?? style ?? childs)
    ? { ...element, classes, attrs, style, childs }
    : undefined
}

function filterClasses(
  classes: PageElementDiff['classes'],
  { excludeClasses }: GetAllElementsFilters,
): PageElementDiff['classes'] {
  const result = classes?.filter(o => !isMatch(excludeClasses, o))
  return result?.length ? result : undefined
}

function filterAttrs(
  attrs: PageElementDiff['attrs'],
  { excludeAttrs, excludeIds }: GetAllElementsFilters,
): PageElementDiff['attrs'] {
  return mapValues(attrs, (value, name) =>
    excludeAttrs?.includes(name) ||
    (name === 'id' && isMatch(excludeIds, value))
      ? undefined
      : value,
  )
}

function filterStyle(
  style: PageElementDiff['style'],
  { excludeStyles }: GetAllElementsFilters,
): PageElementDiff['style'] {
  return mapValues(style, values =>
    mapValues(values, (value, name) =>
      excludeStyles?.includes(name) ? undefined : value,
    ),
  )
}

function filterChilds(
  childs: PageElementDiff['childs'],
  filters: GetAllElementsFilters,
): PageElementDiff['childs'] {
  const results = childs?.map(o => filterElement(o, filters))
  return results?.some(o => o != null) ? results.map(o => o ?? {}) : undefined
}

function isMatch(pattern: null | undefined | RegExp, text: string): boolean {
  // The method test would begin where its last match has ended, if the pattern has the flag g
  return pattern != null && text.search(pattern) >= 0
}

/**
 * Gives an object with the results of func under the same keys. A key for which func gives undefined is left out. If no
 * key is left, it gives undefined
 */
function mapValues<Value, Result>(
  values: null | undefined | Record<string, Value>,
  func: (value: Value, key: string) => Result | undefined,
): Record<string, Result> | undefined {
  const results: Record<string, Result> = {}
  for (const [key, value] of Object.entries(values ?? {})) {
    const result = func(value, key)
    if (result !== undefined) {
      results[key] = result
    }
  }
  return Object.keys(results).length > 0 ? results : undefined
}
