import { isPlainObject } from './isPlainObject'
import { checkJsonLike } from './checkJsonLike'

/**
 * Most fast and very optimized deep equal simple json like objects.
 * null equals undefined, and a property with a null or undefined value equals an absent property.
 * Throws for a value that JSON cannot hold exactly, such as an object of a class, a function,
 * or NaN, when it compares that value with a value that is not identical (===) to it.
 * So that a comparison of equal values runs no check, it checks no other value.
 * Such a value identical to the value at the same place of the other argument counts as equal,
 * and one that the comparison does not reach, because it stops at the first difference,
 * gives no error
 */
export function deepEqualJsonLike(a: any, b: any): boolean {
  // Handle identity comparison and null/undefined cases
  if (a === b) {
    return true
  }
  if (a == null) {
    if (b == null) {
      return true
    }
    checkJsonLike(b, 'deepEqualJsonLike')
    return false
  }
  if (b == null) {
    checkJsonLike(a, 'deepEqualJsonLike')
    return false
  }

  if (Array.isArray(a)) {
    if (!Array.isArray(b)) {
      checkJsonLike(b, 'deepEqualJsonLike')
      return false
    }

    const length = a.length
    if (length !== b.length) {
      return false
    }

    for (let i = 0; i < length; i++) {
      if (!deepEqualJsonLike(a[i], b[i])) {
        return false
      }
    }

    return true
  }

  if (isPlainObject(a)) {
    if (!isPlainObject(b)) {
      checkJsonLike(b, 'deepEqualJsonLike')
      return false
    }

    for (const key in a) {
      if (Object.prototype.hasOwnProperty.call(a, key)) {
        if (
          !deepEqualJsonLike(
            a[key],
            Object.prototype.hasOwnProperty.call(b, key) ? b[key] : null,
          )
        ) {
          return false
        }
      }
    }
    for (const key in b) {
      if (Object.prototype.hasOwnProperty.call(b, key)) {
        if (
          !Object.prototype.hasOwnProperty.call(a, key) &&
          !deepEqualJsonLike(b[key], null)
        ) {
          return false
        }
      }
    }

    return true
  }

  checkJsonLike(a, 'deepEqualJsonLike')
  checkJsonLike(b, 'deepEqualJsonLike')
  return false
}
