import { checkJsonLike } from './checkJsonLike'

/**
 * A total order of JSON-like values, as a comparator for Array.prototype.sort.
 * It returns 0 exactly when deepEqualJsonLike returns true,
 * so null and undefined equal an absent property, and the order of keys does not matter.
 * It throws for a value that JSON cannot hold exactly, such as an object of a class,
 * a function, or NaN, when it compares that value with a value that is not identical (===) to it.
 * So such a value identical to the value at the same place of the other argument compares as 0,
 * and one that the comparison skips, because it cannot change the order, gives no error
 */
export function compareJsonLike(a: any, b: any): -1 | 0 | 1 {
  if (a === b) {
    return 0
  }
  if (a == null) {
    if (b == null) {
      return 0
    }
    checkJsonLike(b, 'compareJsonLike')
    return -1
  }
  if (b == null) {
    checkJsonLike(a, 'compareJsonLike')
    return 1
  }
  const type = typeof a
  if (type !== typeof b) {
    checkJsonLike(a, 'compareJsonLike')
    checkJsonLike(b, 'compareJsonLike')
    return type < typeof b ? -1 : 1
  }
  if (type !== 'object') {
    checkJsonLike(a, 'compareJsonLike')
    checkJsonLike(b, 'compareJsonLike')
    return a < b ? -1 : 1
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) {
      checkJsonLike(b, 'compareJsonLike')
      return -1
    }
    const length = a.length < b.length ? a.length : b.length
    for (let i = 0; i < length; i++) {
      const result = compareJsonLike(a[i], b[i])
      if (result !== 0) {
        return result
      }
    }
    return a.length < b.length ? -1 : a.length > b.length ? 1 : 0
  }
  if (Array.isArray(b)) {
    checkJsonLike(a, 'compareJsonLike')
    return 1
  }
  checkJsonLike(a, 'compareJsonLike')
  checkJsonLike(b, 'compareJsonLike')
  // The smallest key whose values differ decides, so the order of the keys does not matter;
  // a missing key reads as null
  let minKey: string | null = null
  let minKeyResult: -1 | 0 | 1 = 0
  for (const key in a) {
    if (
      Object.prototype.hasOwnProperty.call(a, key) &&
      (minKey == null || key < minKey)
    ) {
      const result = compareJsonLike(
        a[key],
        Object.prototype.hasOwnProperty.call(b, key) ? b[key] : null,
      )
      if (result !== 0) {
        minKey = key
        minKeyResult = result
      }
    }
  }
  for (const key in b) {
    if (
      Object.prototype.hasOwnProperty.call(b, key) &&
      !Object.prototype.hasOwnProperty.call(a, key) &&
      (minKey == null || key < minKey)
    ) {
      const result = compareJsonLike(null, b[key])
      if (result !== 0) {
        minKey = key
        minKeyResult = result
      }
    }
  }
  return minKeyResult
}
