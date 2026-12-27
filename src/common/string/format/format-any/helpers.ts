// noinspection JSUnfilteredForInLoop
// The loop for...in takes the inherited properties too, which the inspection reports

import { isPlainObject } from 'src/common/object/isPlainObject'
import type { Obj } from 'src/common/types/common'
import { formatDate } from '../formatDate'
import { getObjectId } from '../getObjectId'
import { truncateString } from '../truncateString'
import type { Context } from './context'
import type { FormatAnyOptions } from './types'

export function truncate(text: string, options: FormatAnyOptions): string {
  return truncateString(text, options.maxStringLength, options.truncateOptions)
}

/** With pretty, indents the lines after the first one, so that a text of several lines stays under its key */
export function indentLines(
  text: string,
  { pretty }: FormatAnyOptions,
  depth: number,
): string {
  return pretty ? text.replace(/\n/gu, `\n${'  '.repeat(depth)}`) : text
}

/** Formats a primitive or a function. A string gets quotes only inside an object, where the depth is above 0 */
export function formatNotObject(
  value: unknown,
  options: FormatAnyOptions,
  depth: number,
): string {
  if (typeof value === 'string') {
    const text = truncate(value, options)
    return depth > 0 ? JSON.stringify(text) : text
  }
  if (typeof value === 'function') {
    if (options.dontExpandFunctions) {
      const id = options.showObjectId ? `#${getObjectId(value)}` : ''
      return `function ${value.name || 'anonymous'}${id}`
    }
    return indentLines(truncate(String(value), options), options, depth)
  }
  return typeof value === 'bigint' ? `${value}n` : String(value)
}

/** Formats an object that has no items, such as a Date. It gives null for any other object */
export function formatWithoutItems(
  obj: object,
  options: FormatAnyOptions,
): string | null {
  if (obj instanceof Date) {
    // The function formatDate throws for a negative year
    return obj.getFullYear() < 0 ? obj.toISOString() : formatDate(obj)
  }
  if (obj instanceof RegExp) {
    return truncate(String(obj), options)
  }
  if (obj instanceof ArrayBuffer || ArrayBuffer.isView(obj)) {
    const id = options.showObjectId ? `#${getObjectId(obj)}` : ''
    return `${getClassName(obj)}${id}[${obj.byteLength}]`
  }
  return null
}

/** Gives an empty text for a plain object, and for an object whose class has no name */
function getClassName(obj: object): string {
  if (isPlainObject(obj)) {
    return ''
  }
  // By its type, every object has a constructor. But an object can lack it, or have an own property with this name that
  // holds any value
  const objClass = obj.constructor as null | undefined | { name?: string }
  const name = objClass?.name ?? ''
  // An object made by Object.create from a plain one, or a plain object of an iframe
  return name === 'Object' ? '' : name
}

/** Gives the name, the message, and the stack of the error */
export function getErrorText(error: Error): string {
  const text = String(error)
  // By its type, the stack is a string. But Error.prepareStackTrace of V8 can give any value
  const { stack } = error as { stack?: unknown }
  if (typeof stack !== 'string' || !stack) {
    return text
  }
  // In V8 the stack begins with the name and the message. In Firefox and Safari it has only the places in the code
  return stack.startsWith(text) ? stack : `${text}\n${stack}`
}

// The text of an error holds these properties
const ERROR_TEXT_KEYS = ['name', 'message', 'stack']
// These two hold the errors behind an error. For example, fetch of Node.js throws only "fetch failed", and its cause is
// the error of the network
const ERROR_CAUSE_KEYS = ['cause', 'errors']

/**
 * Gives the keys of the properties of the error that its text does not hold, with cause and errors at the end. If
 * isExpanded is false, it gives only these two
 */
export function getErrorKeys(error: Error, isExpanded: boolean): string[] {
  const keys: string[] = []
  if (isExpanded) {
    const isDomException = error instanceof DOMException
    for (const key in error) {
      if (
        !ERROR_TEXT_KEYS.includes(key) &&
        !ERROR_CAUSE_KEYS.includes(key) &&
        // A DOMException, such as the error of an aborted fetch, inherits 25 constants of an old standard, and the
        // property code, which is only a number for its name
        !(isDomException && key in DOMException.prototype)
      ) {
        keys.push(key)
      }
    }
  }
  // Error and AggregateError create cause and errors as hidden properties, which for...in leaves out
  for (let i = 0, len = ERROR_CAUSE_KEYS.length; i < len; i++) {
    const key = ERROR_CAUSE_KEYS[i]
    if (Object.prototype.hasOwnProperty.call(error, key)) {
      keys.push(key)
    }
  }
  return keys
}

/** Reads a property. If its getter throws, it gives the message of the error in place of the value */
export function tryGetValue(obj: object, key: string | number): unknown {
  try {
    return (obj as Obj)[key]
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`
  }
}

/** Puts the key of the next item into the path, and tells whether filter keeps this item */
export function enterItem(
  { needsPath, path, filter }: Context,
  key: string | number,
  value: unknown,
  depth: number,
): boolean {
  if (!needsPath) {
    return true
  }
  path[depth] = String(key)
  return !filter || filter(path, value)
}

/** If items has as many texts as maxItems allows, adds `...` for the rest, and gives true */
export function cutItems({ maxItems }: Context, items: string[]): boolean {
  if (items.length < maxItems) {
    return false
  }
  items.push('...')
  return true
}

/** Joins the texts of the items on one line or, with pretty, on a line each */
export function joinItems(
  { pretty }: Context,
  start: string,
  items: readonly string[],
  end: string,
  depth: number,
): string {
  if (items.length === 0) {
    return start + end
  }
  if (!pretty) {
    return start + items.join(', ') + end
  }
  const lineBreak = `\n${'  '.repeat(depth)}`
  const text = items.join(`,${lineBreak}  `)
  return `${start}${lineBreak}  ${text}${lineBreak}${end}`
}

/** What stands in front of the opening bracket of an object, such as `Item ` or `Item#5 ` */
export function getPrefix(
  context: Context,
  obj: object,
  name?: string,
): string {
  const title = getTitle(context, obj, name)
  return title && `${title} `
}

/** What stands for an object whose items are not printed, such as `Item` or `Item#5` */
export function getShortText(context: Context, obj: object): string {
  return getTitle(context, obj) || 'Object'
}

/** Gives the name with the id if the object has to show it. Without an id, a plain object gives an empty text */
export function getTitle(
  context: Context,
  obj: object,
  name: string = getClassName(obj),
): string {
  return isIdShown(context, obj) ? `${name}#${getObjectId(obj)}` : name
}

export function isIdShown(
  { showObjectId, repeated }: Context,
  obj: object,
): boolean {
  return !!showObjectId || !!repeated?.has(obj)
}
