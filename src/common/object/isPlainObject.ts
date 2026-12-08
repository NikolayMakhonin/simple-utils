/**
 * Whether a value is a plain object: an object whose prototype is Object.prototype or null. An object made by the
 * code of another realm, such as an iframe, gives false, because its prototype is the Object.prototype of that realm
 */
export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (value == null || typeof value !== 'object') {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}
