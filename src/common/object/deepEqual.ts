import { isPlainObject } from './isPlainObject'

/**
 * Whether two values hold the same data. Arrays and plain objects are compared by everything inside them, and so are
 * objects of the same built-in class that holds data: Date, RegExp, Map, Set, Number, String, Boolean, ArrayBuffer, its
 * views, such as Uint8Array, and the Buffer of Node.js. The order of the keys, and that of the entries of a Map or a Set,
 * does not matter.
 * Any other value equals only itself, by Object.is, also an object of a class derived from one of these. So NaN equals
 * NaN, and 0 does not equal -0.
 * Unlike in deepEqualJsonLike, null, undefined, and an absent property differ, and no value is an error. But for two
 * objects that refer to themselves, it throws the error of the engine for a full stack
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return deepEqualItems(a, b)
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    return deepEqualProperties(a, b)
  }
  return (
    typeof a === 'object' &&
    typeof b === 'object' &&
    a !== null &&
    b !== null &&
    deepEqualInstances(a, b)
  )
}

function deepEqualItems(a: ArrayLike<unknown>, b: ArrayLike<unknown>): boolean {
  const { length } = a
  if (length !== b.length) {
    return false
  }
  for (let i = 0; i < length; i++) {
    const itemA = a[i]
    const itemB = b[i]
    // The function deepEqual begins with the same check. But without the check here, equal arrays of 8 to 1000 numbers
    // took 11 to 28% longer, once deepEqual had also met other kinds of values
    if (!Object.is(itemA, itemB) && !deepEqual(itemA, itemB)) {
      return false
    }
  }
  return true
}

type Properties = Record<string | symbol, unknown>

function deepEqualProperties(a: Properties, b: Properties): boolean {
  // The keys that are symbols or not enumerable are data too. With for...in, objects that differ in them would be equal.
  // With Reflect.ownKeys, which gives all keys at once, equal objects of 1 to 200 keys took 1.7 to 2.1 times as long
  return (
    deepEqualByKeys(a, b, Object.getOwnPropertyNames) &&
    deepEqualByKeys(a, b, Object.getOwnPropertySymbols)
  )
}

/** Compares the properties whose keys getKeys gives */
function deepEqualByKeys(
  a: Properties,
  b: Properties,
  getKeys: (value: Properties) => (string | symbol)[],
): boolean {
  const keys = getKeys(a)
  if (keys.length !== getKeys(b).length) {
    return false
  }
  for (let i = 0, len = keys.length; i < len; i++) {
    const key = keys[i]
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !deepEqual(a[key], b[key])
    ) {
      return false
    }
  }
  return true
}

/** Compares two objects of classes. Without a class in common, or with one that is not built in, they are not equal */
function deepEqualInstances(a: object, b: object): boolean {
  // An object of a derived class can hold more than its built-in class shows, so only the class itself counts
  const classPrototype: unknown = Reflect.getPrototypeOf(a)
  if (classPrototype !== Reflect.getPrototypeOf(b)) {
    return false
  }
  switch (classPrototype) {
    case Date.prototype:
    case Number.prototype:
    case String.prototype:
    case Boolean.prototype:
      return Object.is(a.valueOf(), b.valueOf())
    case RegExp.prototype: {
      // With toString, two equal ones took 6.7 to 7.3 times as long
      const { source, flags } = a as RegExp
      return source === (b as RegExp).source && flags === (b as RegExp).flags
    }
    case Map.prototype:
    case Set.prototype:
      return deepEqualMaps(a as MapOrSet, b as MapOrSet)
    default:
      return deepEqualBytes(a, b, classPrototype)
  }
}

type MapOrSet = Map<unknown, unknown> | Set<unknown>

function deepEqualMaps(a: MapOrSet, b: MapOrSet): boolean {
  if (a.size !== b.size) {
    return false
  }
  // Most keys are primitives, which a lookup finds. Only the entries that it does not find are compared pair by pair,
  // because the time of this grows with the square of their count
  const entries = getEntriesMissing(a, b)
  // The sizes are equal, so if no entry of `a` is missing in `b`, none of `b` is missing in `a`
  return (
    entries.length === 0 ||
    deepEqualInAnyOrder(entries, getEntriesMissing(b, a))
  )
}

/**
 * Gives the entries of `map` whose key `other` does not have, or has with another value. The entry of an item of a Set
 * has this item as its key and as its value
 */
function getEntriesMissing(map: MapOrSet, other: MapOrSet): unknown[] {
  const entries: unknown[] = []
  map.forEach((value: unknown, key: unknown) => {
    if (
      !other.has(key) ||
      (other instanceof Map && !deepEqual(value, other.get(key)))
    ) {
      entries.push([key, value])
    }
  })
  return entries
}

function deepEqualInAnyOrder(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  for (const item of a) {
    const index = b.findIndex(o => deepEqual(item, o))
    if (index < 0) {
      return false
    }
    // Each item of `b` counts once
    b.splice(index, 1)
  }
  return true
}

/**
 * Compares two objects of the class with this prototype by their bytes. They are equal only if this class is
 * ArrayBuffer, one of its views, or the class Buffer of Node.js
 */
function deepEqualBytes(
  a: object,
  b: object,
  classPrototype: unknown,
): boolean {
  // Two objects of a class that is not built in come here too. Without this quick check, they took 55 to 59% longer
  if (!ArrayBuffer.isView(a) && !(a instanceof ArrayBuffer)) {
    return false
  }
  const global: { Buffer?: { prototype: unknown } } = globalThis
  const hasOnlyBytes =
    classPrototype === ArrayBuffer.prototype ||
    classPrototype === DataView.prototype ||
    // The classes of the typed arrays, such as Uint8Array, all derive from the same one
    Object.getPrototypeOf(classPrototype) ===
      Object.getPrototypeOf(Uint8Array.prototype) ||
    classPrototype === global.Buffer?.prototype
  return hasOnlyBytes && deepEqualItems(getBytes(a), getBytes(b))
}

function getBytes(value: object): Uint8Array {
  return ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value as ArrayBuffer)
}
