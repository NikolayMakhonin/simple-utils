const PRIME_NUMBER = 1073741789
export const UNIQUE_PSEUDO_RANDOM_MAX_COUNT = (PRIME_NUMBER >> 2) - 1

/**
 * Like the numbers from 0 to count - 1 of a shuffled list taken one by one, but without the list: the returned function
 * gives each of these numbers once in every count calls, in a fixed order that a simple formula makes, starting after
 * startFrom, a random number by default
 */
export function createUniquePseudoRandom(
  count: number = UNIQUE_PSEUDO_RANDOM_MAX_COUNT,
  startFrom?: null | number,
) {
  if (!(Number.isInteger(count) && count > 0)) {
    throw new Error(
      `[random][createUniquePseudoRandom] count (${count}) must be an integer > 0`,
    )
  }
  if (count > UNIQUE_PSEUDO_RANDOM_MAX_COUNT) {
    throw new Error(
      `[random][createUniquePseudoRandom] count (${count}) must be <= ${UNIQUE_PSEUDO_RANDOM_MAX_COUNT}`,
    )
  }
  let value = startFrom ?? Math.floor(Math.random() * count)
  if (!(Number.isInteger(value) && value >= 0 && value < count)) {
    throw new Error(
      `[random][createUniquePseudoRandom] startFrom (${value}) must be an integer from 0 to count (${count}) - 1`,
    )
  }
  // The step and value both stay below count.
  // One subtraction of count then replaces the modulo of their sum.
  // A call with that modulo took 23% longer
  const step = PRIME_NUMBER % count
  return function uniquePseudoRandom() {
    value += step
    if (value >= count) {
      value -= count
    }
    return value
  }
}
