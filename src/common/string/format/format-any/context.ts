import type { FormatAnyOptions } from './types'

/** What the functions of one call of formatAny share */
export type Context = FormatAnyOptions & {
  /** Infinity without the option */
  readonly maxDepth: number
  /** Infinity without the option */
  readonly maxItems: number
  /** The keys from the root value to the present one, which filter and customToString get */
  readonly path: string[]
  /** False without filter and customToString. Then nobody reads the path, so nothing is written into it */
  readonly needsPath: boolean
  /** The objects that are in the text already, so that each further place of them gets only the id */
  visited: Set<object>
  /** The objects that came again. It is null as long as there are none */
  repeated: Set<object> | null
}

/**
 * Copies the options one by one, so that every context has the same shape. V8 finds the properties of such objects
 * fastest, while each caller passes an object of another shape. When the functions read the options from the object of
 * the caller, an array of 100 numbers took 25% more time in Node.js 22
 */
export function createContext(options: FormatAnyOptions): Context {
  return {
    pretty: options.pretty,
    filter: options.filter,
    maxDepth: getLimit('maxDepth', options.maxDepth),
    maxItems: getLimit('maxItems', options.maxItems),
    maxStringLength: options.maxStringLength,
    truncateOptions: options.truncateOptions,
    showObjectId: options.showObjectId,
    showArrayIndex: options.showArrayIndex,
    dontExpandClassInstances: options.dontExpandClassInstances,
    dontExpandFunctions: options.dontExpandFunctions,
    customToString: options.customToString,
    path: [],
    needsPath: options.filter != null || options.customToString != null,
    visited: new Set(),
    repeated: null,
  }
}

/** Gives Infinity for a missing limit. A fraction counts as the integer below it, as in truncateString */
function getLimit(name: string, value: null | undefined | number): number {
  if (value == null) {
    return Infinity
  }
  // The negated comparison also rejects NaN
  if (!(value >= 0)) {
    throw new Error(`[formatAny] ${name} (${value}) should be >= 0`)
  }
  return Math.floor(value)
}
