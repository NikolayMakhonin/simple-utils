import {
  formatAny,
  type FormatAnyOptions,
} from 'src/common/string/format/format-any'
import { truncateString } from 'src/common/string/format/truncateString'
import { Matcher, type MatcherArgs } from './Matcher'

export function isMatcher(value: unknown): value is Matcher<unknown> {
  return value instanceof Matcher
}

const FORMAT_OPTIONS: FormatAnyOptions = {
  // A report has to show how two objects of one class differ
  expandClassInstances: true,
  maxDepth: 1,
  maxItems: 5,
  customToString: value =>
    isMatcher(value)
      ? truncateString(value.toString(), NAME_LENGTH_MAX, {
          appendEllipsis: true,
        })
      : null,
}

// The greatest length of the name of a matcher inside a list. The name of a list holds the names of its items, so
// without a limit, lists inside lists would have very long names
const NAME_LENGTH_MAX = 50

/**
 * Gives the short text of a value for a report: of a matcher its name, and of any other value its content.
 * @param actual the value that the matcher had to match. The name of a matcher can depend on it
 */
export function expectedToString(expected: unknown, actual?: unknown): string {
  if (isMatcher(expected)) {
    return expected.toString(actual)
  }
  // The function formatAny gives quotes only to the strings inside an object. Without them, the text 5 would look like
  // the number 5
  return typeof expected === 'string'
    ? JSON.stringify(expected)
    : formatAny(expected, FORMAT_OPTIONS)
}

/**
 * Gives the text of the options of a matcher, to be put after its name, such as `({min: 1})`. It leaves out the options
 * `name` and `expected`, those in excludeKeys, and those that are missing or false. If none is left, the text is empty
 */
export function argsToString(
  args: null | undefined | MatcherArgs<never>,
  ...excludeKeys: string[]
): string {
  const entries = Object.entries<unknown>(args ?? {}).filter(
    ([key, value]) =>
      key !== 'name' &&
      key !== 'expected' &&
      !excludeKeys.includes(key) &&
      value != null &&
      value !== false,
  )
  return entries.length > 0
    ? `(${formatAny(Object.fromEntries(entries), FORMAT_OPTIONS)})`
    : ''
}
