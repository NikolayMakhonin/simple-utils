import { isPlainObject } from './isPlainObject'
import { setOwnProperty } from './setOwnProperty'
import { checkJsonLike } from './checkJsonLike'

// TODO: Add options, disable sort by default
/**
 * Copies plain objects and arrays recursively, sorting the keys of plain objects
 * and removing their properties with null or undefined values.
 * Throws for a value that JSON cannot hold exactly,
 * such as an object of a class, a function, or NaN
 */
export function getNormalizedObject<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map(getNormalizedObject) as any
  }
  if (!isPlainObject(obj)) {
    checkJsonLike(obj, 'getNormalizedObject')
    return obj
  }

  const result: Record<string, unknown> = {}
  const keys = Object.keys(obj).sort()
  for (let i = 0, len = keys.length; i < len; i++) {
    const key = keys[i]
    const value = getNormalizedObject(obj[key])
    if (value != null) {
      setOwnProperty(result, key, value)
    }
  }
  return result as T
}
