// noinspection JSUnfilteredForInLoop
// The loop for...in prints the inherited properties too, which the inspection reports

import { isPlainObject } from 'src/common/object/isPlainObject'
import { type Context, createContext } from './context'
import {
  cutItems,
  enterItem,
  formatNotObject,
  formatWithoutItems,
  getClassName,
  getErrorKeys,
  getErrorText,
  getPrefix,
  getShortText,
  getTitle,
  indentLines,
  isIdShown,
  joinItems,
  truncate,
  tryGetValue,
} from './helpers'
import type { FormatAnyOptions, FormatAnyToString } from './types'

/**
 * Gives a text of any value for a person who reads a log or a message. It looks like the value in the code, such as
 * `{a: 1, b: "x"}`, but a string that is the value itself has no quotes. Unlike JSON, it also shows undefined, a
 * bigint, a Map, a Set, and an error with its stack, its cause, and its other properties. A function is only its name,
 * unless expandFunctions is set, and an object of a class is only the name of its class, unless expandClassInstances
 * is set. An ArrayBuffer and its views show only their size in bytes, such as `Uint8Array[16]`.
 * An object that occurs several times, for example inside itself, has its items only at one place, with an id in front,
 * such as `#5 {a: 1}`. Its other places have only the id, such as `#5`, or `Item#5` for an object of a class. The same
 * object has the same id in every call.
 * Without options, the length of the text has no limit, so set limits for a value that can be large.
 * It throws if maxDepth, maxItems, or maxStringLength is below 0 or NaN. It can skip this check for a value that does
 * not need the limit, such as a number
 */
export function formatAny(
  value: unknown,
  options?: null | FormatAnyOptions,
): string {
  // A fast path for a primitive and for a function, which need nothing of what formatRoot creates. Without this path, a
  // short text took 3 times as long in Node.js 22
  if (
    (value == null || typeof value !== 'object') &&
    !options?.customToString
  ) {
    return formatNotObject(value, options ?? OPTIONS_DEFAULT, 0)
  }
  return formatRoot(value, options ?? OPTIONS_DEFAULT)
}

const OPTIONS_DEFAULT: FormatAnyOptions = {}

function formatRoot(value: unknown, options: FormatAnyOptions): string {
  const context = createContext(options)
  const text = formatValue(context, value, 0)
  if (context.repeated == null || options.showObjectId) {
    return text
  }
  // An object that came again is only an id in the text, such as #5. The object at its first place has to show this id
  // too, but only now it is known which objects came again. So the value is formatted once more
  context.visited = new Set()
  return formatValue(context, value, 0)
}

/** Formats a value that lies inside as many objects as depth says. The root value has the depth 0 */
function formatValue(context: Context, value: unknown, depth: number): string {
  if (context.customToString) {
    // The function that customToString gets is created in formatByCustom. When it was created here, an array of 100
    // numbers took 7% more time in Node.js 22, also without customToString
    const text = formatByCustom(context, context.customToString, value, depth)
    if (text != null) {
      return text
    }
  }
  if (value == null || typeof value !== 'object') {
    return formatNotObject(value, context, depth)
  }
  return (
    formatWithoutItems(value, context) ?? formatObject(context, value, depth)
  )
}

/** Gives null if customToString gives no text */
function formatByCustom(
  context: Context,
  customToString: FormatAnyToString,
  value: unknown,
  depth: number,
): string | null {
  const text = customToString(value, context.path, o =>
    formatValue(context, o, depth),
  )
  return text == null ? null : truncate(text, context)
}

/** Formats an object with its items. If the text holds this object already, it gives only the id */
function formatObject(context: Context, obj: object, depth: number): string {
  const { visited } = context
  if (visited.has(obj)) {
    context.repeated ??= new Set()
    context.repeated.add(obj)
    return getShortText(context, obj)
  }
  if (depth >= context.maxDepth && !(obj instanceof Error)) {
    return getShortText(context, obj)
  }
  visited.add(obj)
  const text = formatContents(context, obj, depth)
  if (context.needsPath) {
    // Removes the keys that the items of the object have put into the path
    context.path.length = depth
  }
  return text
}

function formatContents(context: Context, obj: object, depth: number): string {
  if (isPlainObject(obj)) {
    return formatProperties(context, obj, depth)
  }
  if (Array.isArray(obj)) {
    return formatArray(context, obj, depth)
  }
  if (obj instanceof Error) {
    return formatError(context, obj, depth)
  }
  if (obj instanceof Map) {
    return formatMap(context, obj, depth)
  }
  if (obj instanceof Set) {
    return formatSet(context, obj, depth)
  }
  if (
    obj instanceof Number ||
    obj instanceof String ||
    obj instanceof Boolean
  ) {
    // An object such as new Number(1). Its value is no property, so it would print as Number {}
    const text = formatNotObject(obj.valueOf(), context, depth + 1)
    return `${getTitle(context, obj)}(${text})`
  }
  return formatClassInstance(context, obj, depth)
}

/** Gives the name of the class of the object alone, or the object with its properties if the option asks for them */
function formatClassInstance(
  context: Context,
  obj: object,
  depth: number,
): string {
  if (!context.expandClassInstances) {
    const name = getClassName(obj)
    // An object whose class has no name, such as a plain object of an iframe, would be only `Object`, which tells nothing
    if (name) {
      return getTitle(context, obj, name)
    }
  }
  return formatProperties(context, obj, depth)
}

function formatArray(
  context: Context,
  arr: readonly unknown[],
  depth: number,
): string {
  const items: string[] = []
  for (let i = 0, len = arr.length; i < len; i++) {
    const value = tryGetValue(arr, i)
    if (enterItem(context, i, value, depth)) {
      if (cutItems(context, items)) {
        break
      }
      const text = formatValue(context, value, depth + 1)
      items.push(context.showArrayIndex ? `${i}: ${text}` : text)
    }
  }
  // The brackets show that it is an array, so it needs no name
  const prefix = getPrefix(context, arr, '')
  return joinItems(context, `${prefix}[`, items, ']', depth)
}

function formatMap(
  context: Context,
  map: ReadonlyMap<unknown, unknown>,
  depth: number,
): string {
  const items: string[] = []
  let index = 0
  for (const [key, value] of map) {
    if (enterItem(context, index, value, depth)) {
      if (cutItems(context, items)) {
        break
      }
      const keyText = formatValue(context, key, depth + 1)
      const valueText = formatValue(context, value, depth + 1)
      items.push(`[${keyText}, ${valueText}]`)
    }
    index++
  }
  return joinItems(context, `${getPrefix(context, map)}[`, items, ']', depth)
}

function formatSet(
  context: Context,
  set: ReadonlySet<unknown>,
  depth: number,
): string {
  const items: string[] = []
  let index = 0
  for (const value of set) {
    if (enterItem(context, index, value, depth)) {
      if (cutItems(context, items)) {
        break
      }
      items.push(formatValue(context, value, depth + 1))
    }
    index++
  }
  return joinItems(context, `${getPrefix(context, set)}[`, items, ']', depth)
}

function formatProperties(
  context: Context,
  obj: object,
  depth: number,
): string {
  const items: string[] = []
  // The inherited properties are printed too, because an object of the browser, such as an event, has most of its
  // properties in its prototype
  for (const key in obj) {
    if (!addProperty(context, items, obj, key, depth)) {
      break
    }
  }
  return joinItems(context, `${getPrefix(context, obj)}{`, items, '}', depth)
}

/** Adds `key: value` to items, unless filter leaves the property out. It gives false if items is full */
function addProperty(
  context: Context,
  items: string[],
  obj: object,
  key: string,
  depth: number,
): boolean {
  const value = tryGetValue(obj, key)
  if (!enterItem(context, key, value, depth)) {
    return true
  }
  if (cutItems(context, items)) {
    return false
  }
  items.push(`${key}: ${formatValue(context, value, depth + 1)}`)
  return true
}

/** Gives the text of the error with its stack, and behind it its other properties, such as code and cause */
function formatError(context: Context, error: Error, depth: number): string {
  // The text itself begins with the name of the error, so the class name is needed only together with an id
  const prefix = isIdShown(context, error) ? getPrefix(context, error) : ''
  const errorText = truncate(getErrorText(error), context)
  const text = prefix + indentLines(errorText, context, depth)
  if (depth >= context.maxDepth) {
    return text
  }
  const items: string[] = []
  const keys = getErrorKeys(error)
  for (let i = 0, len = keys.length; i < len; i++) {
    if (!addProperty(context, items, error, keys[i], depth)) {
      break
    }
  }
  return items.length > 0
    ? joinItems(context, `${text} {`, items, '}', depth)
    : text
}
