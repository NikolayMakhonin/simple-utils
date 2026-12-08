/**
 * Like Array.prototype.filter, but returns the same array when every item passes the predicate, so that such a call
 * allocates nothing
 */
export function arrayFilterFast<Item, ItemResult extends Item>(
  arr: Item[],
  predicate: (item: Item) => item is ItemResult,
): ItemResult[]
export function arrayFilterFast<Item>(
  arr: Item[],
  predicate: (item: Item) => boolean,
): Item[]
export function arrayFilterFast<Item>(
  arr: Item[],
  predicate: (item: Item) => boolean,
): Item[] {
  for (let i = 0, len = arr.length; i < len; i++) {
    if (!predicate(arr[i])) {
      const result = arr.slice(0, i)
      for (let j = i + 1; j < len; j++) {
        const item = arr[j]
        // eslint-disable-next-line sonarjs/nested-control-flow -- the flat forms, a while loop or a for loop with break before the filtering loop, took 9.5% longer when every item of 8 passes
        if (predicate(item)) {
          result.push(item)
        }
      }
      return result
    }
  }
  return arr
}
