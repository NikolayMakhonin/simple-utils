import { describe, expect, it } from 'vitest'
import { sha256Sync } from './sha256Sync'
import { sha256Node } from './-test/sha256Node'

describe('sha256Sync', () => {
  it('hashes an input whose length in bits takes more than 32 bits', () => {
    // 2 ** 29 bytes have 2 ** 32 bits. The 5 further bytes make also the lower 32 bits of the length differ from 0
    const bytes = new Uint8Array(2 ** 29 + 5)
    expect(sha256Sync(bytes)).toBe(sha256Node(bytes))
  })
})
