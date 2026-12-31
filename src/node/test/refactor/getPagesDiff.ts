import { setOwnProperty } from 'src/common/object/setOwnProperty'
import { DIFF_NEW, DIFF_OLD, getObjectsDiff } from './getObjectsDiff'
import type { PageElementDiff, PagesElements } from './types'

/**
 * Compares two results of createPagesElementsChangesTest. Gives null if they are equal, and otherwise a report for a
 * person. The report holds the tests, pages, and states in which something differs, and in them the changed elements,
 * each with its selector and the parts that differ. For an element that only the new result has, it holds
 * `{ '+': selector }`, and for one that only the old result has, `{ '-': selector }`.
 * With checkExistUrlsOnly, it compares only the pages that both results have
 */
export function getPagesDiff(
  pagesOld: PagesElements,
  pagesNew: PagesElements,
  checkExistUrlsOnly?: null | boolean,
): Record<string, unknown> | null {
  return getMapsDiff(pagesOld, pagesNew, (urlsOld, urlsNew) =>
    getMapsDiff(urlsOld, urlsNew, (statesOld, statesNew) =>
      checkExistUrlsOnly && (!statesOld || !statesNew)
        ? null
        : getMapsDiff(statesOld, statesNew, getElementDiff),
    ),
  )
}

/** Compares the values that two objects have under the same key by getDiff, which gives null for equal ones */
function getMapsDiff<Value>(
  mapOld: undefined | Record<string, Value>,
  mapNew: undefined | Record<string, Value>,
  getDiff: (
    valueOld: undefined | Value,
    valueNew: undefined | Value,
  ) => unknown,
): Record<string, unknown> | null {
  const valuesOld = new Map(Object.entries(mapOld ?? {}))
  const valuesNew = new Map(Object.entries(mapNew ?? {}))
  const diffs: Record<string, unknown> = {}
  for (const key of new Set([...valuesOld.keys(), ...valuesNew.keys()])) {
    const diff = getDiff(valuesOld.get(key), valuesNew.get(key))
    if (diff != null) {
      setOwnProperty(diffs, key, diff)
    }
  }
  return Object.keys(diffs).length > 0 ? diffs : null
}

function getElementDiff(
  elementOld: null | undefined | PageElementDiff,
  elementNew: null | undefined | PageElementDiff,
): unknown {
  const {
    selector: selectorOld,
    childs: childsOld,
    ...partsOld
  } = elementOld ?? {}
  const {
    selector: selectorNew,
    childs: childsNew,
    ...partsNew
  } = elementNew ?? {}
  // Every whole element has a tag, so only one of the results has this element
  if ((partsOld.tag == null) !== (partsNew.tag == null)) {
    return { [DIFF_OLD]: selectorOld, [DIFF_NEW]: selectorNew }
  }

  const partsDiff = getObjectsDiff(partsOld, partsNew) as Record<
    string,
    unknown
  > | null
  const childsDiff = getChildsDiff(childsOld, childsNew)
  // If nothing but one child differs, the report goes on with this child. Without this step, a change deep in the page
  // would stand under one level for each element above it. The selector of the child names all these elements
  if (!partsDiff && childsDiff.length <= 1) {
    return childsDiff[0]
  }
  return {
    // The one of the new result, because a person looks for the element in the present page
    selector: selectorNew ?? selectorOld,
    ...partsDiff,
    childs: childsDiff.length > 0 ? childsDiff : undefined,
  }
}

function getChildsDiff(
  childsOld: null | undefined | PageElementDiff[],
  childsNew: null | undefined | PageElementDiff[],
): unknown[] {
  const length = Math.max(childsOld?.length ?? 0, childsNew?.length ?? 0)
  return Array.from({ length }, (_, i) =>
    getElementDiff(childsOld?.[i], childsNew?.[i]),
  ).filter(o => o != null)
}
