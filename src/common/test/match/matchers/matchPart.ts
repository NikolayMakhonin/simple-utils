import { expectedToString } from '../helpers'
import type { Expected } from '../types'
import { matchConvert } from './custom'

/** Like matchConvert, but its name also tells what is expected, for example `array length(3)` */
export function matchPart<Actual, Part>(
  name: string,
  getPart: (actual: Actual) => Part,
  expected: Expected<Part>,
) {
  return matchConvert<Actual, Part>(
    () => `${name}(${expectedToString(expected)})`,
    getPart,
    expected,
  )
}
