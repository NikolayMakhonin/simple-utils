import { Random } from 'src/common/random/Random'
import { randomInt } from 'src/common/random/helpers'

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

/**
 * Like a value that a cache keeps in gzip: the bytes that TextEncoder makes of a JSON text of random items, at least
 * minLength characters long; equal seeds give equal bytes
 */
export function createJsonBytes(seed: number, minLength: number): Uint8Array {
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
