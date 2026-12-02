import { Random } from './Random'
import { getEnumValues } from 'src/common/object/getEnumValues'

export function randomFloat(
  rnd: Random,
  from: number,
  toExclusive?: null | number,
): number {
  if (toExclusive == null) {
    toExclusive = from
    from = 0
  }
  const range = toExclusive - from
  if (!(range > 0 && range < Infinity)) {
    throw new Error(
      `[random][randomFloat] toExclusive (${toExclusive}) - from (${from}) must be a finite number > 0`,
    )
  }
  const value = rnd.next() * range + from
  // When range is small relative to from, the sum can round up to toExclusive.
  // Returning from in this case keeps the results uniform.
  // Each result gets the sums that round to it on both sides.
  // No sum is less than from, so without this case from gets half the share
  return value < toExclusive ? value : from
}

export function randomInt(
  rnd: Random,
  from: number,
  toExclusive?: null | number,
): number {
  // With a fractional from, the result can lie below it,
  // and with a fractional toExclusive, the largest integer gets a smaller share
  if (
    !Number.isInteger(from) ||
    (toExclusive != null && !Number.isInteger(toExclusive))
  ) {
    throw new Error(
      `[random][randomInt] from (${from}) and toExclusive (${toExclusive}) must be integers`,
    )
  }
  return Math.floor(randomFloat(rnd, from, toExclusive))
}

export function randomBoolean(
  rnd: Random,
  trueProbability?: null | number,
): boolean {
  const probability = trueProbability ?? 0.5
  // The negated comparison also rejects NaN
  if (!(probability >= 0 && probability <= 1)) {
    throw new Error(
      `[random][randomBoolean] trueProbability (${trueProbability}) must be from 0 to 1`,
    )
  }
  return rnd.next() < probability
}

/** Returns -1 when there are no weights or all of them are 0 */
export function randomIndexWeighted(rnd: Random, weights: number[]): number
export function randomIndexWeighted(
  rnd: Random,
  length: number,
  getWeight: (index: number) => number,
): number
export function randomIndexWeighted(
  rnd: Random,
  length: number | number[],
  getWeight?: null | ((index: number) => number),
): number {
  if (Array.isArray(length)) {
    const weights = length
    length = weights.length
    getWeight = index => weights[index]
  }
  if (!getWeight) {
    throw new Error('[random][randomIndexWeighted] getWeight is required')
  }
  if (!(Number.isInteger(length) && length >= 0)) {
    throw new Error(
      `[random][randomIndexWeighted] length (${length}) must be an integer >= 0`,
    )
  }

  let totalWeight = 0
  for (let i = 0; i < length; i++) {
    const weight = getWeight(i)
    if (weight < 0) {
      throw new Error(
        `[random][randomIndexWeighted] weight (${weight}) of index ${i} must not be negative`,
      )
    }
    totalWeight += weight
  }
  if (totalWeight === 0) {
    return -1
  }
  let value = randomFloat(rnd, totalWeight)
  let lastIndex = -1
  for (let i = 0; i < length; i++) {
    const weight = getWeight(i)
    if (weight > 0) {
      value -= weight
      if (value < 0) {
        return i
      }
      lastIndex = i
    }
  }
  // Rounding errors can leave value >= 0 after subtracting all weights.
  // In this case the last index with a positive weight is selected, never a zero weight
  return lastIndex
}

export function randomItem<T>(
  rnd: Random,
  items: Array<T> | ArrayLike<T>,
  remove?: null | false,
): T
export function randomItem<T>(
  rnd: Random,
  items: Array<T>,
  remove?: null | boolean,
): T
export function randomItem<T>(
  rnd: Random,
  items: Array<T> | ArrayLike<T>,
  remove?: null | boolean,
): T {
  const length = items.length
  if (length === 0) {
    throw new Error('[random][randomItem] items is empty')
  }
  const index = randomInt(rnd, length)
  const item = items[index]
  if (remove) {
    const arr = items as Array<T>
    arr[index] = arr[length - 1]
    arr.length = length - 1
  }
  return item
}

export function randomItems<T>(
  rnd: Random,
  items: Array<T> | ArrayLike<T>,
  count: number,
  remove?: null | false,
): T[]
export function randomItems<T>(
  rnd: Random,
  items: Array<T>,
  count: number,
  remove?: null | boolean,
): T[]
export function randomItems<T>(
  rnd: Random,
  items: Array<T> | ArrayLike<T>,
  count: number,
  remove?: null | boolean,
): T[] {
  if (!(Number.isInteger(count) && count >= 0)) {
    throw new Error(
      `[random][randomItems] count (${count}) must be an integer >= 0`,
    )
  }
  const result: T[] = []
  for (let i = 0; i < count; i++) {
    result.push(randomItem(rnd, items as Array<T>, remove))
  }
  return result
}

export function randomEnum<EnumType extends Record<string, any>>(
  rnd: Random,
  enumType: EnumType,
  predicate?: null | ((value: EnumType[keyof EnumType]) => boolean),
): EnumType[keyof EnumType] {
  return randomItem(rnd, getEnumValues(enumType, { filter: predicate }))
}

export function arrayShuffle<T>(rnd: Random, array: T[]): T[] {
  for (let i = 1, len = array.length; i < len; i++) {
    const j = randomInt(rnd, 0, i + 1)
    if (i !== j) {
      const temp = array[i]
      array[i] = array[j]
      array[j] = temp
    }
  }
  return array
}
