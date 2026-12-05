import { isPlainObject } from './isPlainObject'

/**
 * Throws for a value that JSON cannot hold exactly, which the JSON-like helpers
 * do not support: an object of a class, such as a Date or a Map, a function,
 * a symbol, a bigint, NaN, Infinity, or -Infinity.
 * Lets through null, undefined, a boolean, a finite number, a string, an array,
 * and a plain object, without a check of the items of an array or an object.
 * funcName names the helper in the message of the error
 */
export function checkJsonLike(value: unknown, funcName: string): void {
  if (
    value == null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    Array.isArray(value) ||
    isPlainObject(value)
  ) {
    return
  }
  throw new Error(`[${funcName}] ${describeValue(value)} is not a JSON value`)
}

function describeValue(value: unknown): string {
  if (typeof value === 'number') {
    return String(value)
  }
  if (typeof value === 'object') {
    const className: unknown = Object.getPrototypeOf(value).constructor?.name
    return className
      ? `an object of class ${className}`
      : 'an object of a class without a name'
  }
  return `a ${typeof value}`
}
