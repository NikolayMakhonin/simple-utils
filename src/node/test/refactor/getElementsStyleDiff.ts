import { equalArray } from 'src/common/object/equalArray'
import type { PageElement, PageElementDiff, PageElementStyle } from './types'

/**
 * Compares two snapshots of the same page in different states. Gives how `state` differs from `base`, or null if it
 * does not differ. If the two elements have different tags, it gives the whole `state`
 */
export function getElementsStyleDiff(
  base: PageElement,
  state: PageElement,
): PageElementDiff | null {
  if (base.tag !== state.tag) {
    return state
  }
  const classes = state.classes ?? []
  const diff: PageElementDiff = {
    classes: equalArray(base.classes ?? [], classes) ? null : classes,
    attrs: getValuesDiff(base.attrs, state.attrs),
    style: getStyleDiff(base.style, state.style),
    childs: getChildsDiff(base.childs, state.childs),
  }
  return (diff.classes ?? diff.attrs ?? diff.style ?? diff.childs)
    ? { selector: state.selector, ...diff }
    : null
}

/** Gives the values that differ, with an empty text for a value that only `base` has */
function getValuesDiff(
  base: null | undefined | Record<string, string>,
  state: null | undefined | Record<string, string>,
): Record<string, string> | null {
  const diff: Record<string, string> = {}
  for (const name of Object.keys({ ...base, ...state })) {
    const value = state?.[name]
    if (value !== base?.[name]) {
      diff[name] = value ?? ''
    }
  }
  return Object.keys(diff).length > 0 ? diff : null
}

function getStyleDiff(
  base: null | undefined | PageElementStyle,
  state: null | undefined | PageElementStyle,
): PageElementDiff['style'] {
  const diff = {
    _: getValuesDiff(base?._, state?._),
    before: getValuesDiff(base?.before, state?.before),
    after: getValuesDiff(base?.after, state?.after),
  }
  return (diff._ ?? diff.before ?? diff.after) ? diff : null
}

function getChildsDiff(
  base: null | undefined | PageElement[],
  state: null | undefined | PageElement[],
): PageElementDiff[] | null {
  const length = Math.max(base?.length ?? 0, state?.length ?? 0)
  const diffs = Array.from({ length }, (_, i) =>
    getChildDiff(base?.[i], state?.[i]),
  )
  return diffs.some(o => o != null) ? diffs.map(o => o ?? {}) : null
}

/** One of the two can be missing, but not both */
function getChildDiff(
  base: undefined | PageElement,
  state: undefined | PageElement,
): PageElementDiff | null {
  return base && state
    ? getElementsStyleDiff(base, state)
    : (state ?? { tag: '', selector: base?.selector })
}
