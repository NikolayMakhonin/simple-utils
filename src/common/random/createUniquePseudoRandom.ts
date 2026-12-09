// The inverse of the golden ratio, (sqrt(5) - 1) / 2
const GOLDEN_RATIO_INVERSE = 0.6180339887498949
// The largest count, 2^30 - 1, keeps count, every number, and every sum that the returned function computes within the
// small integers that V8 holds in 31 bits when it compresses pointers, as Chrome does.
// V8 holds a larger number there as an object on the heap, which every call that computes it would allocate
export const UNIQUE_PSEUDO_RANDOM_MAX_COUNT = 0x3fffffff

/**
 * Like the numbers from 0 to count - 1 of a shuffled list taken one by one, but without the list: the returned function
 * gives each of these numbers once in every count calls, in a scattered order where each next number lies a fixed step
 * after the previous one, modulo count, starting after startFrom, a random number by default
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
  const stepMinusCount = findScatteringStep(count) - count
  return function uniquePseudoRandom() {
    // Adding step - count leaves value negative exactly when value + step stays below count.
    // The sign bit of a negative value then adds count back.
    // A branch in place of these two lines took 62 to 67% longer at the counts 1000, 1025, and 268435459
    value += stepMinusCount
    // eslint-disable-next-line @typescript-eslint/no-magic-numbers -- The shift by 31 spreads the sign bit of a 32-bit integer over all bits
    value += (value >> 31) & count
    return value
  }
}

/**
 * Like count times the inverse golden ratio, rounded, but raised to the first number coprime with count, so that adding
 * it modulo count gives each number once in every count additions, in a scattered order
 */
function findScatteringStep(count: number): number {
  // A step near count times the inverse golden ratio scatters the numbers.
  // With such a step, no count up to 1000 gives a run of more than 6 numbers that only rise or only fall.
  // A fixed step, such as a large prime, would be 1 or count - 1 modulo some counts.
  // The numbers of such counts would rise or fall one by one
  let step = Math.round(count * GOLDEN_RATIO_INVERSE)
  let stepIncrement = 1
  /* eslint-disable @typescript-eslint/no-magic-numbers -- An even number is a multiple of 2, and consecutive odd numbers differ by 2 */
  if (count % 2 === 0) {
    // An even count shares the divisor 2 with every even step.
    // Its search therefore tries the odd steps alone, which gives the same step as a search of every step.
    // A creation then took 19% less time at the counts 1000 to 1555, 25% less at the 16 largest counts, and 42 to
    // 48% less at 833662830, whose search of every step tries 24 steps
    step |= 1
    stepIncrement = 2
  }
  /* eslint-enable @typescript-eslint/no-magic-numbers */
  while (greatestCommonDivisor(count, step) !== 1) {
    step += stepIncrement
  }
  return step
}

/**
 * The argument first must be at least second.
 * With a smaller first, the first round gives a negative difference, and the function returns a wrong result or never
 * returns
 */
function greatestCommonDivisor(first: number, second: number): number {
  let dividend = first
  let divisor = second
  while (divisor !== 0) {
    // The remainder of a round whose quotient is 1 is the difference, which takes no division.
    // Such rounds are 79% of the rounds of the search of a step at the counts 2 to 100000, as the step lies near
    // count times the inverse golden ratio.
    // A division in every round took 43 to 45% longer per creation at the largest count, 2^30 - 1
    let remainder = dividend - divisor
    if (remainder >= divisor) {
      remainder %= divisor
    }
    dividend = divisor
    divisor = remainder
  }
  return dividend
}
