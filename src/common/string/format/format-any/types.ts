import type { TruncateStringOptions } from '../truncateString'

export type FormatAnyOptions = {
  /** Puts each item of an object, an array, a Map, or a Set on its own line. Without it, only `, ` separates them */
  pretty?: null | boolean
  /** Leaves out the items for which it gives false */
  filter?: null | FormatAnyFilter
  /**
   * How many levels of nested objects to print with their items. With 1, an object inside the printed value is only the
   * name of its class, such as `Object`, and with 0, the printed value itself is. An error still has its text there,
   * but no properties. A Date, a RegExp, and an ArrayBuffer with its views are printed as usual. By default, all levels
   * are printed
   */
  maxDepth?: null | number
  /**
   * How many items of each object, array, Map, or Set to print. After them, `...` stands for the rest. By default, all
   * items are printed
   */
  maxItems?: null | number
  /**
   * The greatest length of each single text: of a string without its quotes, a regular expression, the source of a
   * function, an error with its stack, and a text of customToString. By default, no text is cut
   */
  maxStringLength?: null | number
  /** How to cut a text that is longer than maxStringLength */
  truncateOptions?: null | TruncateStringOptions
  /**
   * Prints the id of each object, such as `Item#5 {...}`, but not of a Date or a RegExp. A function shows its id only
   * without expandFunctions. Without showObjectId, only an object that occurs several times has an id
   */
  showObjectId?: null | boolean
  /** Prints the index of each item of an array, such as `[0: "a"]` */
  showArrayIndex?: null | boolean
  /**
   * Prints an object of a class with its properties, such as `Item {a: 1}`. Without this option, it is only the name of
   * its class, such as `Item`. The option has no effect on an error, an Array, a Map, a Set, a Date, a RegExp, an
   * ArrayBuffer with its views, and an object such as `new Number(1)`. An object whose class has no name always shows
   * its properties
   */
  expandClassInstances?: null | boolean
  /** Prints the source of a function. Without this option, a function is only its name, such as `function name` */
  expandFunctions?: null | boolean
  /** Gives a text of its own for some of the values */
  customToString?: null | FormatAnyToString
}

/**
 * Tells whether to print an item of an object, an array, a Map, or a Set. It can be asked twice for one item.
 * @param path the keys that lead from the printed value to the item, such as `['a', '0']` for `{ a: [item] }`. In an
 * array, a Map, and a Set, the key is the index of the item. formatAny changes this array after the call, so copy it if
 * you need it later
 * @param value the item. For an entry of a Map, it is the value of the entry
 */
export type FormatAnyFilter = (
  path: readonly string[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An item can be any value, and filters read its properties without a cast
  value: any,
) => boolean

/**
 * Gives the text of a value, or null to print the value as usual. It is asked for every value that comes into the text:
 * for the printed value itself, each item inside it, and each key of a Map. It can be asked twice for one of them.
 * @param path the same as for FormatAnyFilter. For the printed value itself it is empty, and for a key of a Map it is
 * the path of the entry
 * @param format gives the text of another value at the same place, for example of a property of value. It asks this
 * function too, so do not pass value itself
 */
export type FormatAnyToString = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- It can be any value, and functions read its properties without a cast
  value: any,
  path: readonly string[],
  format: (value: unknown) => string,
) => string | null | undefined
