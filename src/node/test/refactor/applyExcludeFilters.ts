import type {
  TElementDiff,
  TGetAllElementsFilters,
  TPagesElements,
} from './types'

/**
 * Leaves out of a saved result what excludeAttrs, excludeIds, excludeClasses, and excludeStyles leave out of a new
 * snapshot. So a result that was saved before such a filter was added still fits the new snapshots
 */
export function applyExcludeFilters(
  pages: TPagesElements,
  filters: TGetAllElementsFilters,
): TPagesElements {
  const result = mapValues(pages, urls =>
    mapValues(urls, states =>
      mapValues(states, element => filterElement(element, filters)),
    ),
  )
  return result ?? {}
}

/** Gives undefined for a difference that has nothing left */
function filterElement(
  element: TElementDiff,
  filters: TGetAllElementsFilters,
): TElementDiff | undefined {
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
  classes: TElementDiff['classes'],
  { excludeClasses }: TGetAllElementsFilters,
): TElementDiff['classes'] {
  const result = classes?.filter(o => !isMatch(excludeClasses, o))
  return result?.length ? result : undefined
}

function filterAttrs(
  attrs: TElementDiff['attrs'],
  { excludeAttrs, excludeIds }: TGetAllElementsFilters,
): TElementDiff['attrs'] {
  return mapValues(attrs, (value, name) =>
    excludeAttrs?.includes(name) ||
    (name === 'id' && isMatch(excludeIds, value))
      ? undefined
      : value,
  )
}

function filterStyle(
  style: TElementDiff['style'],
  { excludeStyles }: TGetAllElementsFilters,
): TElementDiff['style'] {
  return mapValues(style, values =>
    mapValues(values, (value, name) =>
      excludeStyles?.includes(name) ? undefined : value,
    ),
  )
}

function filterChilds(
  childs: TElementDiff['childs'],
  filters: TGetAllElementsFilters,
): TElementDiff['childs'] {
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
