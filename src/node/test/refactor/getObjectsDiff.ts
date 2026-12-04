import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'

export const DIFF_OLD = '-'
export const DIFF_NEW = '+'

/**
 * Compares two JSON-like values and gives null when they are equal.
 * For a changed value it gives { '-': old, '+': new }.
 * For two plain objects it gives an object of the differences of the keys that changed,
 * and for two arrays the list of the differences of the changed items, without their indexes.
 * Other objects, such as a Date, are equal exclusively when they are the same object.
 * handleDiff can replace each difference, or drop it by returning null
 */
export function getObjectsDiff(
  valueOld,
  valueNew,
  handleDiff?: null | ((valueOld, valueNew, diffs: any) => any),
) {
  if (valueOld === valueNew) {
    return null
  }
  if (Array.isArray(valueOld)) {
    if (Array.isArray(valueNew)) {
      let diffs: any[] | null = null

      for (
        let i = 0, len = Math.max(valueOld.length, valueNew.length);
        i < len;
        i++
      ) {
        const diff = getObjectsDiff(valueOld[i], valueNew[i], handleDiff)
        if (diff != null) {
          if (!diffs) {
            diffs = []
          }
          diffs.push(diff)
        }
      }

      if (diffs != null && handleDiff) {
        diffs = handleDiff(valueOld, valueNew, diffs)
      }

      return diffs
    }
  } else if (isPlainObject(valueOld)) {
    if (isPlainObject(valueNew)) {
      let diffs: Record<string, any> | null = null

      for (const key in valueOld) {
        if (Object.prototype.hasOwnProperty.call(valueOld, key)) {
          const diff = getObjectsDiff(
            valueOld[key],
            Object.prototype.hasOwnProperty.call(valueNew, key)
              ? valueNew[key]
              : void 0,
            handleDiff,
          )
          if (diff != null) {
            if (!diffs) {
              diffs = {}
            }
            setOwnProperty(diffs, key, diff)
          }
        }
      }
      for (const key in valueNew) {
        if (
          Object.prototype.hasOwnProperty.call(valueNew, key) &&
          !Object.prototype.hasOwnProperty.call(valueOld, key)
        ) {
          const diff = getObjectsDiff(void 0, valueNew[key], handleDiff)
          if (diff != null) {
            if (!diffs) {
              diffs = {}
            }
            setOwnProperty(diffs, key, diff)
          }
        }
      }

      if (diffs != null && handleDiff) {
        diffs = handleDiff(valueOld, valueNew, diffs)
      }

      return diffs
    }
  }

  let diffs = {
    [DIFF_OLD]: valueOld,
    [DIFF_NEW]: valueNew,
  }

  if (handleDiff) {
    diffs = handleDiff(valueOld, valueNew, diffs)
  }

  return diffs
}
