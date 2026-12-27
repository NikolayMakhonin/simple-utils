import type { WalkPathLogOptions } from './types'

// The width of 999 999 999 999 999 bytes, so the paths stand in one column for all sizes below 1 PB
const SIZE_WIDTH = 19

/** Writes the size and the path of an item as a line of the log, if the options do not leave it out */
export async function logWalkItem(
  { maxNestedLevel, minTotalContentSize, handleLog }: WalkPathLogOptions,
  itemPath: string,
  level: number,
  totalSize: number,
): Promise<void> {
  if (
    level > (maxNestedLevel ?? Infinity) ||
    totalSize < (minTotalContentSize ?? 0)
  ) {
    return
  }
  const sizeText = totalSize.toLocaleString('en-US').replace(/,/gu, ' ')
  const message = `${sizeText.padStart(SIZE_WIDTH)}: ${itemPath}`
  if (handleLog) {
    await handleLog(message)
  } else {
    console.log(message)
  }
}
