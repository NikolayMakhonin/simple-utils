import { checkJsonLike } from './checkJsonLike'
import { isPlainObject } from './isPlainObject'

/**
 * Like checkJsonLike, but it also checks everything inside of an array or a plain object. For an object that refers to
 * itself, it throws the error of the engine for a full stack
 */
export function deepCheckJsonLike(value: unknown, funcName: string): void {
  if (Array.isArray(value)) {
    for (let i = 0, len = value.length; i < len; i++) {
      deepCheckJsonLike(value[i], funcName)
    }
  } else if (isPlainObject(value)) {
    for (const key in value) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        deepCheckJsonLike(value[key], funcName)
      }
    }
  } else {
    checkJsonLike(value, funcName)
  }
}
