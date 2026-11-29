/** Throws for a count of slots that is not an integer >= 0, with prefix in front of the message */
export function checkPoolCount(count: number, prefix: string): void {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`${prefix} count (${count}) should be an integer >= 0`)
  }
}
