import type { Matcher } from '../Matcher'
import type { Expected } from '../types'
import { getExpectedLength } from './getExpectedLength'
import { MatcherString, type MatchStringPattern } from './MatcherString'
import { matchPart } from './matchPart'
import { matchWithType } from './matchWithType'
import type { MatchIntArgs } from './numbers'

/** Matches every text, or only those in which the regular expression finds something or which the function accepts */
export function matchString(pattern?: null | MatchStringPattern) {
  return new MatcherString({ pattern })
}

/** Matches a text by its length. It takes the same args as matchArrayLength. Without them, the text must not be empty */
export function matchStringLength(
  args?: null | MatchIntArgs | Expected<number>,
) {
  return matchWithType(
    'string',
    matchPart<string, number>(
      'string length',
      o => o.length,
      getExpectedLength(args),
    ),
  )
}

/** Matches a text that is a UUID, with its four dashes or without any, in lower or upper case */
export function matchUuid(): Matcher<string> {
  return new MatcherString({
    pattern:
      /^(?:[\da-fA-F]{8}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{12}|[\da-fA-F]{32})$/u,
    name: 'uuid',
  })
}
