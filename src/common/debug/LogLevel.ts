import type { EnumOf } from 'src/common/types/common'

/**
 * Like the levels of a logging library, but numbers that grow from the most severe level to the least severe one, so
 * that a level used as a limit admits the messages of every level up to it; none, the smallest, admits no message
 */
export type LogLevel = EnumOf<typeof LogLevel>
export const LogLevel = {
  none: 0,
  error: 1,
  warn: 2,
  debug: 3,
} as const
