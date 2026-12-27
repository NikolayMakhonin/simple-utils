import { isPlainObject } from 'src/common/object/isPlainObject'
import { setOwnProperty } from 'src/common/object/setOwnProperty'

/* eslint-disable @typescript-eslint/no-explicit-any -- The values have the form that the data of the caller gives them,
   and with unknown, every transform and every caller would need casts to read them */

/**
 * Gets a value and gives what takes its place. `keyOrIndex` is the place of the value in `parent`. Both are null for
 * the outermost value. The argument `transform` is the function itself
 */
export type ObjectTransform = (
  value: any,
  keyOrIndex: string | number | null | undefined,
  parent: any,
  transform: ObjectTransform,
) => any

/**
 * Gives a copy of a JSON-like value, in which transform has replaced the value itself and every value inside it. It
 * begins with the outermost value and goes on inside the result of transform. So transform never gets a value that it
 * has removed together with an outer one. Objects of a class, such as a Date, are not copied.
 * For the outermost value, pass null as keyOrIndex and as parent
 */
export function objectTransform(
  value: unknown,
  keyOrIndex: string | number | null | undefined,
  parent: unknown,
  transform: ObjectTransform,
): any {
  const result: unknown = transform(value, keyOrIndex, parent, transform)
  if (Array.isArray(result)) {
    return result.map((item, index): unknown =>
      objectTransform(item, index, result, transform),
    )
  }
  if (isPlainObject(result)) {
    const copy = {}
    for (const [key, item] of Object.entries(result)) {
      setOwnProperty(copy, key, objectTransform(item, key, result, transform))
    }
    return copy
  }
  return result
}
/* eslint-enable @typescript-eslint/no-explicit-any */
