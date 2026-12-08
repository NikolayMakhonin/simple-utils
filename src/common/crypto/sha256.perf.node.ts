import { describe, it } from 'vitest'
import crypto from 'node:crypto'
import { calcPerformance } from 'rdtsc/node'
import { sha256 } from './sha256'
import { sha256Node } from './-test/sha256Node'

describe('calcSha256', () => {
  it('perf', { timeout: 60 * 1000 }, () => {
    const len = 10
    let bytes = crypto.randomBytes(len)
    const result = calcPerformance({
      time: 10000,
      timeGc: 1000,
      funcs: [
        () => {},
        () => {
          return sha256Node(bytes)
        },
        () => {
          return sha256(bytes)
        },
        () => {
          bytes = crypto.randomBytes(len)
        },
      ],
    })

    console.log(
      `[test][sha256] CPU cycles per call; len: ${len}` +
        '; funcs: empty function, sha256Node, sha256, crypto.randomBytes',
      result,
    )
  })
})
