const PRIME_NUMBER = 1073741789
export const UNIQUE_PSEUDO_RANDOM_MAX_COUNT = (PRIME_NUMBER >> 2) - 1

/**
 * Very simple algorithm for generating unique pseudo-random numbers in range 0..count-1
 * Some kind of shuffle without extra memory allocation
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
  if (startFrom == null) {
    startFrom = Math.floor(Math.random() * count)
  }
  if (!(Number.isInteger(startFrom) && startFrom >= 0 && startFrom < count)) {
    throw new Error(
      `[random][createUniquePseudoRandom] startFrom (${startFrom}) must be an integer from 0 to count (${count}) - 1`,
    )
  }
  let value = startFrom
  return function uniquePseudoRandom() {
    value = (value + PRIME_NUMBER) % count
    return value
  }
}
