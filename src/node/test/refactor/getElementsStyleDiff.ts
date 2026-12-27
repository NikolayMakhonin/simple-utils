import { equalArray } from 'src/common/object/equalArray'
import type { TElement, TElementDiff, TNameValue, TStyle } from './types'

/**
 * Compares two snapshots of the same page in different states. Gives how `state` differs from `base`, or null if it
 * does not differ. If the two elements have different tags, it gives the whole `state`
 */
export function getElementsStyleDiff(
  base: TElement,
  state: TElement,
): TElementDiff | null {
  if (base.tag !== state.tag) {
    return state
  }
  const classes = state.classes ?? []
  const diff: TElementDiff = {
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
  base: null | undefined | TNameValue,
  state: null | undefined | TNameValue,
): TNameValue | null {
  const diff: TNameValue = {}
  for (const name of Object.keys({ ...base, ...state })) {
    const value = state?.[name]
    if (value !== base?.[name]) {
      diff[name] = value ?? ''
    }
  }
  return Object.keys(diff).length > 0 ? diff : null
}

function getStyleDiff(
  base: null | undefined | TStyle,
  state: null | undefined | TStyle,
): TElementDiff['style'] {
  const diff = {
    _: getValuesDiff(base?._, state?._),
    before: getValuesDiff(base?.before, state?.before),
    after: getValuesDiff(base?.after, state?.after),
  }
  return (diff._ ?? diff.before ?? diff.after) ? diff : null
}

function getChildsDiff(
  base: null | undefined | TElement[],
  state: null | undefined | TElement[],
): TElementDiff[] | null {
  const length = Math.max(base?.length ?? 0, state?.length ?? 0)
  const diffs = Array.from({ length }, (_, i) =>
    getChildDiff(base?.[i], state?.[i]),
  )
  return diffs.some(o => o != null) ? diffs.map(o => o ?? {}) : null
}

/** One of the two can be missing, but not both */
function getChildDiff(
  base: undefined | TElement,
  state: undefined | TElement,
): TElementDiff | null {
  return base && state
    ? getElementsStyleDiff(base, state)
    : (state ?? { tag: '', selector: base?.selector })
}
