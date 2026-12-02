// noinspection PointlessBitwiseExpressionJS
// | 0 and >>> 0 convert numbers to 32-bit integers here, which the inspection takes for no-ops

// from here: https://stackoverflow.com/a/47593316/5221762
/** @param seed - integer number; only its lowest 32 bits are used */
function mulberry32(seed: number): () => number {
  return function _mulberry32() {
    seed = (seed + 0x6d2b79f5) | 0
    let t = seed
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) / 4294967296 + 0.5
  }
}

function randomWithoutSeed() {
  return Math.random()
}

export function getRandomSeed(): number {
  // from: https://stackoverflow.com/a/47593316/5221762
  return (Math.random() * 2 ** 32) >>> 0
}

export function getRandomFunc(seed?: null | number) {
  if (seed == null) {
    return randomWithoutSeed
  }
  if (!Number.isInteger(seed)) {
    throw new Error(`[random][getRandomFunc] seed (${seed}) must be an integer`)
  }
  return mulberry32(seed)
}

/**
 * Generate random number in range [0..1) like Math.random() or other,
 * but can be pseudorandom with seed
 */
export class Random {
  readonly #seed: number | null | undefined
  readonly #rnd: () => number

  constructor(seed?: null | number) {
    this.#seed = seed
    this.#rnd = getRandomFunc(seed)
  }

  get seed(): number | null | undefined {
    return this.#seed
  }

  nextSeed(): number {
    // from: https://stackoverflow.com/a/47593316/5221762
    return (this.next() * 2 ** 32) >>> 0
  }

  nextRandom(): Random {
    return new Random(this.nextSeed())
  }

  next(): number {
    return this.#rnd()
  }

  clone(): Random {
    return new Random(this.#seed)
  }
}
