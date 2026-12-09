import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { compressGzip, type CompressLevel } from './compressGzip'
import { Random } from 'src/common/random/Random'
import { randomInt } from 'src/common/random/helpers'

describe('compressGzip perf', () => {
  const WORDS = [
    'gzip',
    'cache',
    'value',
    'level',
    'file',
    'name',
    'data',
    'time',
  ]
  // Each measured call compresses this many different inputs, as the callers compress different values
  const INPUTS_COUNT = 16

  // The inputs in the form that the callers give: the values of a cache are JSON texts that TextEncoder encodes
  function createJsonBytes(seed: number, minLength: number): Uint8Array {
    const rnd = new Random(seed)
    const items: unknown[] = []
    let length = 0
    while (length < minLength) {
      const item = {
        id: randomInt(rnd, 0, 1000000),
        name: WORDS[randomInt(rnd, 0, WORDS.length)],
        tags: [WORDS[randomInt(rnd, 0, WORDS.length)]],
        value: randomInt(rnd, 0, 1000) / 10,
      }
      items.push(item)
      length += JSON.stringify(item).length + 1
    }
    return new TextEncoder().encode(JSON.stringify(items))
  }

  function createRepeatedCall(minLength: number, level: CompressLevel) {
    const inputs: Uint8Array[] = []
    for (let i = 0; i < INPUTS_COUNT; i++) {
      inputs.push(createJsonBytes(i, minLength))
    }
    const options = { level }
    // Vitest turns an import into a getter that every call reads, while the bundle calls the function directly
    const target = compressGzip
    return () => {
      let length = 0
      for (let i = 0; i < INPUTS_COUNT; i++) {
        length += target(inputs[i], options).length
      }
      return length
    }
  }

  it('compressGzip on JSON texts of about 100 bytes at level 6 and of about 10000 bytes at the levels 0, 1, 6, and 9', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        createRepeatedCall(100, 6),
        createRepeatedCall(10000, 0),
        createRepeatedCall(10000, 1),
        createRepeatedCall(10000, 6),
        createRepeatedCall(10000, 9),
      ],
    })
    console.log(
      '[test][compressGzip] measured every level of the comment and a small value' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // Best cycles.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [1608213 +/- 88073, 1938101 +/- 61521, 10061400 +/- 276543, 12988836 +/- 789271, 12943809 +/- 566674]
    // Best gc.allocatedBytes.absoluteDiff, the mean of 3 processes +/- its 95% interval:
    // [218224 +/- 0, 14976 +/- 0, 335472 +/- 0, 332936 +/- 0, 332936 +/- 0]
  })
})
