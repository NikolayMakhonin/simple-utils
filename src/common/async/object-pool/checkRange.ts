/**
 * Throws for a range of indices whose start and end are not integers with 0 <= start <= end,
 * with prefix in front of the message
 */
export function checkRange(start: number, end: number, prefix: string): void {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start
  ) {
    throw new Error(
      `${prefix} start (${start}) and end (${end}) should be integers with 0 <= start <= end`,
    )
  }
}
