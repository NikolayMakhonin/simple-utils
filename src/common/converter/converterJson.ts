import { deepCheckJsonLike } from 'src/common/object/deepCheckJsonLike'
import type { Converter } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return -- The function `from` gives
   any, as JSON.parse does, so that a caller can give the value its type without a cast */

const INDENT_SIZE = 2

/**
 * Converts a value into JSON with line breaks and indents, and JSON back into an equal value. A property with the value
 * undefined is left out, and undefined anywhere else comes back as null.
 * The function `to` throws for a value that JSON cannot hold exactly, such as an object of a class, a function, or NaN
 */
export const converterJson: Converter<any, string> = {
  to: value => {
    const json = JSON.stringify(value ?? null, null, INDENT_SIZE)
    // After JSON.stringify, which throws for an object that refers to itself. This check would never end for it
    deepCheckJsonLike(value, 'converterJson')
    return json
  },
  from: json => JSON.parse(json),
}
