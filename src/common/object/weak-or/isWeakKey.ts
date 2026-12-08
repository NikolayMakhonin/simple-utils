/**
 * Like the check that WeakMap makes on its keys, but false for every symbol, so that a value that passes works as a
 * weak key in every engine. Engines before ES2023 refuse a symbol as a weak key
 */
export function isWeakKey(key: unknown): key is object {
  if (key == null) {
    return false
  }
  return typeof key === 'object' || typeof key === 'function'
}
