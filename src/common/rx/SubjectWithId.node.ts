import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('SubjectWithId', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./SubjectWithId.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(570)
  })
})
