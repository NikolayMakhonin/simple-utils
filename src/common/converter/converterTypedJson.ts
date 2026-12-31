import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'
import type { Converter } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any -- The converter takes and gives values of any type, and a caller
   can give them their type without a cast, as with JSON.parse */

/**
 * Converts a value into data that JSON can hold, and such data back into a value. The value that comes back equals the
 * first one by deepEqual.
 * What JSON holds stays as it is. Any other value becomes an object whose only key is a dollar sign with the name of its
 * type, such as `{ $undefined: true }`, `{ $number: 'Infinity' }`, `{ $bigint: '1' }`, or `{ $Map: [['a', 1]] }`. These
 * types are undefined, bigint, the numbers NaN, Infinity, -Infinity, and -0, and the classes Date, RegExp, Map, Set,
 * Number, String, Boolean, ArrayBuffer, its views, such as Uint8Array, and the Buffer of Node.js.
 * An object that itself has a single key, which begins with a dollar sign, goes into `{ $Object: ... }`, so that it does
 * not come back as a value of a type.
 * A value of any other type stays as it is, such as a function or an object of another class. A property whose key is a
 * symbol, or that is not enumerable, is left out, as by JSON.stringify. For an object that refers to itself, the function
 * `to` throws the error of the engine for a full stack.
 * The function `from` leaves an object whose single key names no type as it is, because data from elsewhere can have
 * one. It throws for a text that is no value of its type, such as `{ $Date: 'today' }`
 */
export const converterTypedJson: Converter<any, any> = {
  to: toTypedJson,
  from: fromTypedJson,
}

type Properties = Record<string, unknown>

const OBJECT_KEY = '$Object'

function toTypedJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return toItems(value)
  }
  if (isPlainObject(value)) {
    const json = mapProperties(value, toTypedJson)
    // Without $Object, the function `from` would take the key for the name of a type. A key that names no type needs it
    // too, because a later version can have this type
    return getTypeKey(json) == null ? json : { [OBJECT_KEY]: json }
  }
  const typeName = getTypeName(value)
  return typeName == null
    ? value
    : { [`$${typeName}`]: TYPES[typeName].to(value) }
}

function fromTypedJson(json: unknown): unknown {
  if (Array.isArray(json)) {
    return json.map(o => fromTypedJson(o))
  }
  if (!isPlainObject(json)) {
    return json
  }
  const key = getTypeKey(json)
  if (key != null) {
    const data = json[key]
    if (key === OBJECT_KEY && isPlainObject(data)) {
      return mapProperties(data, fromTypedJson)
    }
    const typeName = key.substring(1)
    if (Object.prototype.hasOwnProperty.call(TYPES, typeName)) {
      return TYPES[typeName].from(fromTypedJson(data), typeName)
    }
  }
  return mapProperties(json, fromTypedJson)
}

/** Gives the only key of an object if it begins with a dollar sign, and otherwise null */
function getTypeKey(json: Properties): string | null {
  const keys = Object.keys(json)
  return keys.length === 1 && keys[0].startsWith('$') ? keys[0] : null
}

function mapProperties(
  obj: Properties,
  convert: (value: unknown) => unknown,
): Properties {
  const result: Properties = {}
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      setOwnProperty(result, key, convert(obj[key]))
    }
  }
  return result
}

/** Gives the name that the type of a value has in TYPES, and null for a value of any other type */
function getTypeName(value: unknown): string | null {
  switch (typeof value) {
    case 'undefined':
    case 'bigint':
      return typeof value
    case 'number':
      return Number.isFinite(value) && !Object.is(value, -0) ? null : 'number'
    case 'object':
      return value && getClassName(value)
    default:
      return null
  }
}

function getClassName(value: object): string | null {
  const name = (value as { constructor?: Class }).constructor?.name
  // The prototype decides, because another class can have the same name, and an object of a derived class, which can hold
  // more data, can have the same constructor
  return name != null &&
    Object.prototype.hasOwnProperty.call(TYPES, name) &&
    getClass(name)?.prototype === Reflect.getPrototypeOf(value)
    ? name
    : null
}

type Class = new (data: unknown) => object

function getClass(name: string): Class | undefined {
  return (globalThis as unknown as Record<string, Class | undefined>)[name]
}

type Type = {
  /** Gives data that JSON can hold */
  to: (value: any) => unknown
  from: (data: any, typeName: string) => unknown
}

/** For a class whose constructor takes the items of the object, or its entries */
const ITEMS: Type = { to: toItems, from: createInstance }

/** For a class whose objects hold a primitive, such as `new Number(1)` */
const PRIMITIVE: Type = {
  to: (value: object) => toTypedJson(value.valueOf()),
  from: createInstance,
}

/** The types of the values that JSON cannot hold, by their names. For objects, this is the name of their class */
const TYPES: Readonly<Record<string, Type>> = {
  undefined: { to: () => true, from: () => undefined },
  number: { to: numberToText, from: textToNumber },
  bigint: { to: String, from: BigInt },
  Date: { to: (date: Date) => date.toJSON(), from: textToDate },
  RegExp: { to: String, from: textToRegExp },
  Map: ITEMS,
  Set: ITEMS,
  Number: PRIMITIVE,
  String: PRIMITIVE,
  Boolean: PRIMITIVE,
  ArrayBuffer: {
    to: (buffer: ArrayBuffer) => toItems(new Uint8Array(buffer)),
    from: (bytes: number[]) => Uint8Array.from(bytes).buffer,
  },
  DataView: {
    to: ({ buffer, byteOffset, byteLength }: DataView) =>
      toItems(new Uint8Array(buffer, byteOffset, byteLength)),
    from: (bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer),
  },
  Int8Array: ITEMS,
  Uint8Array: ITEMS,
  Uint8ClampedArray: ITEMS,
  Int16Array: ITEMS,
  Uint16Array: ITEMS,
  Int32Array: ITEMS,
  Uint32Array: ITEMS,
  BigInt64Array: ITEMS,
  BigUint64Array: ITEMS,
  Float16Array: ITEMS,
  Float32Array: ITEMS,
  Float64Array: ITEMS,
  Buffer: {
    to: toItems,
    from: (bytes: number[]) => globalThis.Buffer.from(bytes),
  },
}

/** Converts the items of an array or of a Set, or the entries of a Map */
function toItems(values: Iterable<unknown>): unknown[] {
  const items: unknown[] = []
  for (const value of values) {
    items.push(toTypedJson(value))
  }
  return items
}

function createInstance(data: unknown, className: string): object {
  const Class = getClass(className)
  if (!Class) {
    throw new Error(
      `[converterTypedJson] this environment has no class ${className}`,
    )
  }
  return new Class(data)
}

function numberToText(value: number): string {
  return Object.is(value, -0) ? '-0' : String(value)
}

function textToNumber(text: unknown): number {
  const value = Number(text)
  // A person can write the data by hand. Without this check, a typo would give NaN
  if (numberToText(value) !== text) {
    throw new Error(
      `[converterTypedJson] $number (${String(text)}) should be NaN, Infinity, -Infinity, or -0`,
    )
  }
  return value
}

function textToDate(text: string | null): Date {
  // For a Date without a valid time, toJSON has given null
  const date = new Date(text ?? NaN)
  // As for a number, a typo would otherwise give a Date without a valid time
  if (text != null && Number.isNaN(date.getTime())) {
    throw new Error(
      `[converterTypedJson] $Date (${text}) should be a date, such as 2026-12-31T00:00:00.000Z`,
    )
  }
  return date
}

function textToRegExp(text: string): RegExp {
  // The flags have no slash, so the last one ends the expression
  const end = text.lastIndexOf('/')
  return new RegExp(text.substring(1, end), text.substring(end + 1))
}
