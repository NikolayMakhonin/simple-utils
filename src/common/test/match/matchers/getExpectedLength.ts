import { isMatcher } from '../helpers'
import type { Expected } from '../types'
import { matchInt, type MatchIntArgs } from './numbers'

export function getExpectedLength(
  args: null | undefined | MatchIntArgs | Expected<number>,
): Expected<number> {
  return typeof args === 'number' || isMatcher(args)
    ? args
    : matchInt(args ?? { min: 1 })
}
