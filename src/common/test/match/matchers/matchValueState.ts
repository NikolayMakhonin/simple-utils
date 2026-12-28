import type { ValueState } from 'src/common/async/value-state/ValueState'
import type { MatchObject } from './MatcherObject'
import { matchObject } from './objects'
import { matchAny, matchBoolean, matchOptional } from './values'

/**
 * Matches a ValueState by its properties. The properties that args leaves out can have every value of their type, or be
 * missing
 */
export function matchValueState<T>(args: MatchObject<Partial<ValueState<T>>>) {
  return matchObject<ValueState<T>>({
    // Only the type needs this key, because the comparison takes no symbols
    [Symbol.toStringTag]: matchAny(),
    loading: matchOptional(matchBoolean()),
    hasValue: matchOptional(matchBoolean()),
    value: matchAny(),
    hasError: matchOptional(matchBoolean()),
    error: matchAny(),
    ...args,
  })
}
