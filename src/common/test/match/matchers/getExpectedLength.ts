import { isMatcher } from '../helpers'
import type { Expected } from '../types'
import { matchInt, type MatchIntArgs } from './numbers'

export function getExpectedLength(
  args: MatchIntArgs | Expected<number>,
): Expected<number> {
  return typeof args === 'number' || isMatcher(args) ? args : matchInt(args)
}
